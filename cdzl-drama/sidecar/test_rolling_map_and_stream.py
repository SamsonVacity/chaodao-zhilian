"""滚动分集规划 + 流式断流防半截稿 + 候选地图门禁后提交 单元测试。"""

import json
import pathlib
import tempfile
import unittest
from unittest import mock

from cdzl_drama import episode_map, llm, pipeline, preflight
from cdzl_drama.project import Project, build_prompt, load_skill_for
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


def _rec(ep: str, span: str) -> dict:
    return {
        "episode_id": ep,
        "title": f"{ep} 标题",
        "goal": f"{ep} 主角促成具体变化",
        "hook": "开场钩子",
        "conflict": "对手筹码与反扑",
        "turn": "局势转折动作",
        "climax": "高潮与爽点兑现",
        "ending_hook": "集尾悬念",
        "handoff_state": "交接现场事实",
        "setup_payoff": ["F1 埋下"],
        "locations": ["废土仓库"],
        "characters": ["苏砚"],
        "chapter_range": span,
    }


def _jsonl(recs: list) -> str:
    return "\n".join(json.dumps(r, ensure_ascii=False) for r in recs)


def _combined(main: str, block: str) -> str:
    return f"{main}\n\n{episode_map.BEGIN}\n{block}\n{episode_map.END}\n"


def _write_official_map(proj: Project, recs: list) -> pathlib.Path:
    p = episode_map.map_path(proj.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(_jsonl(recs) + "\n", encoding="utf-8")
    return p


def _make_proj(root: pathlib.Path, planned: int = 100, chapters: int = 20,
               extracts: int = 1, episodes: dict = None) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text("{}", encoding="utf-8")
        eps_meta = episodes if episodes is not None else {"EP001": {}}
        (folder / ".cdzl-drama.json").write_text(
            json.dumps({
                "id": "demo",
                "title": "滚动实测",
                "brief": {"episode_count": str(planned), "target_seconds": "60", "aspect_ratio": "16:9"},
                "episodes": eps_meta,
                "comfy": {},
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        sa = folder / "项目开发" / "source-analysis"
        ch = sa / "chapters"
        ch.mkdir(parents=True, exist_ok=True)
        idx = {
            "source": {"artifact": "原著.txt", "char_count": chapters * 2000},
            "chapters": [{"sequence": i, "source_number": i, "title": f"第{i}章"} for i in range(1, chapters + 1)],
        }
        (sa / "_index.json").write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
        for i in range(1, extracts + 1):
            (ch / f"ch-{i}-extract.md").write_text(
                f"# ch-{i} 第{i}章\n\n## 情节点\nP1 行动 | 第{i}章核心事件 | 涉及：苏砚 | 功能：变局\n",
                encoding="utf-8",
            )
        return Project.load("demo")


MAIN_OUTLINE = (
    "# EP001 分集大纲\n\n## 分集定位\n本集完成开局觉醒与金手指验证，集尾抛出追兵悬念。\n\n"
    "## 分集情节\n" + "主角在废土觉醒分子分解能力并夺取聚变电池逃回主世界完成验证。" * 22
)


class _FakeResp:
    def __init__(self, payload: bytes):
        self._buf = payload

    def __enter__(self):
        return self

    def __exit__(self, *args):
        return False

    def read1(self, n: int) -> bytes:
        if not self._buf:
            return b""
        chunk, self._buf = self._buf[:400], self._buf[400:]
        return chunk


class StreamCompletenessTest(unittest.TestCase):
    def tearDown(self):
        llm._set_finish_reason("")

    def test_premature_eof_without_finish_marker_raises(self):
        payload = 'data: {"choices":[{"delta":{"content":"半截正文"},"finish_reason":null}]}\n\n'.encode("utf-8")
        with mock.patch.object(llm, "_post", return_value=_FakeResp(payload)):
            with self.assertRaises(llm.LLMError) as ctx:
                "".join(llm.stream([{"role": "user", "content": "x"}]))
        self.assertIn("未收到结束标记", str(ctx.exception))

    def test_finish_reason_present_without_done_is_accepted(self):
        payload = (
            'data: {"choices":[{"delta":{"content":"完整正文"},"finish_reason":null}]}\n\n'
            'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        ).encode("utf-8")
        with mock.patch.object(llm, "_post", return_value=_FakeResp(payload)):
            text = "".join(llm.stream([{"role": "user", "content": "x"}]))
        self.assertEqual(text, "完整正文")
        self.assertEqual(llm.finish_reason(), "stop")

    def test_gateway_sse_error_event_raises_llm_error(self):
        payload = (
            'data: {"choices":[{"delta":{"content":"一半"},"finish_reason":null}]}\n\n'
            'data: {"error":{"message":"aborted due to timeout"}}\n\n'
        ).encode("utf-8")
        with mock.patch.object(llm, "_post", return_value=_FakeResp(payload)):
            with self.assertRaises(llm.LLMError) as ctx:
                "".join(llm.stream([{"role": "user", "content": "x"}]))
        self.assertIn("模型流返回错误事件", str(ctx.exception))

    def test_pipeline_does_not_write_partial_doc_or_map_on_cutoff(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, extracts=1,
                                  episodes={"EP001": {"analyze": {"status": "passed"}}})
                proj.write_doc(BY_ID["develop"], "EP001", MAIN_OUTLINE)
                old_doc = proj.read_doc(BY_ID["develop"], "EP001")
                old_map = _write_official_map(proj, [_rec("EP001", "第1章")]).read_bytes()
                # 模拟网关 300 秒掐断：只吐了半截大纲 + 半截地图区块，然后干净 EOF（无 finish_reason / [DONE]）
                half = (MAIN_OUTLINE + "\n\n" + episode_map.BEGIN + '\n{"episode_id":"EP001","title":"半')
                payload = (
                    "data: " + json.dumps({"choices": [{"delta": {"content": half}, "finish_reason": None}]}, ensure_ascii=False) + "\n\n"
                ).encode("utf-8")
                with mock.patch.object(llm, "_post", return_value=_FakeResp(payload)):
                    evs = list(pipeline.run(proj, "EP001", mode="step", stage_id="develop", overwrite=True))
                done = [p for e, p in evs if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "error", done)
                self.assertIn("未收到结束标记", done["reason"])
                self.assertEqual(proj.read_doc(BY_ID["develop"], "EP001"), old_doc, "半截大纲绝不能覆盖原稿")
                self.assertEqual(episode_map.map_path(proj.path).read_bytes(), old_map, "正式地图绝不能被污染")


class RollingMapPlanningTest(unittest.TestCase):
    def test_ch1_only_rolling_prompt_and_gate_unlocks_write(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, chapters=1324, extracts=1,
                                  episodes={"EP001": {"analyze": {"status": "passed"}}})
                self.assertIsNone(proj.block_reason(BY_ID["develop"], "EP001"))
                self.assertTrue(proj.can_run(BY_ID["develop"], "EP001"))
                msgs, stats = build_prompt(
                    BY_ID["develop"], load_skill_for(BY_ID["develop"]), proj, "EP001", ""
                )
                prompt = msgs[-1]["content"]
                self.assertTrue(stats.get("map_required"))
                self.assertIn("只输出 1 行 EP001", prompt)
                self.assertIn("滚动", prompt)
                self.assertNotIn("正好 100 行", prompt)

                # 模型只输出 EP001 一集区间（第1章），计划 100 集也不应拦
                block = _jsonl([_rec("EP001", "第1章")])
                proj.write_doc(BY_ID["develop"], "EP001", _combined(MAIN_OUTLINE, block))
                self.assertFalse(episode_map.map_path(proj.path).exists())
                g = proj.gate(BY_ID["develop"], "EP001")
                self.assertTrue(g["ok"], g["reasons"])
                mst = episode_map.status(proj)
                self.assertTrue(mst["valid"])
                self.assertTrue(mst["matches_plan"])
                self.assertFalse(mst["full_plan_covered"])
                self.assertEqual(mst["episode_count"], 1)
                self.assertIsNone(proj.block_reason(BY_ID["write"], "EP001"))
                self.assertTrue(proj.can_run(BY_ID["write"], "EP001"))

    def test_zero_extracted_blocks_develop_and_preflight(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, chapters=100, extracts=0)
                br = proj.block_reason(BY_ID["develop"], "EP001")
                self.assertIsNotNone(br)
                self.assertIn("还没有拆解任何章节", br)
                self.assertFalse(proj.can_run(BY_ID["develop"], "EP001"))
                r = preflight.check(
                    proj, "EP001", {"stages": ["develop"], "_quota_fn": lambda n: {"status": "unlimited"}},
                    probe_fn=lambda: {"ok": True, "models": []},
                )
                self.assertFalse(r["ok"])
                self.assertTrue(any(b.get("stage") == "develop" for b in r["blockers"]), r["blockers"])

    def test_bad_json_candidate_does_not_overwrite_official_map(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, extracts=3)
                mp = _write_official_map(proj, [_rec("EP001", "第1章")])
                before = mp.read_bytes()
                bad_block = _jsonl([_rec("EP001", "第1章")]) + '\n{"episode_id":"EP002","title":"截断行'
                proj.write_doc(BY_ID["develop"], "EP001", _combined(MAIN_OUTLINE, bad_block))
                g = proj.gate(BY_ID["develop"], "EP001")
                self.assertFalse(g["ok"])
                self.assertTrue(any("合法 JSON" in r or "分集地图" in r for r in g["reasons"]))
                self.assertEqual(mp.read_bytes(), before, "坏 JSON 行地图绝不能覆盖正式地图")
                self.assertFalse(episode_map.candidate_path(proj.path).exists())

    def test_unextracted_chapter_in_candidate_rejected(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, extracts=1)
                mp = _write_official_map(proj, [_rec("EP001", "第1章")])
                before = mp.read_bytes()
                # 只拆了第 1 章，模型却把未拆的第 1-5 章划给 EP001
                block = _jsonl([_rec("EP001", "第1-5章")])
                proj.write_doc(BY_ID["develop"], "EP001", _combined(MAIN_OUTLINE, block))
                g = proj.gate(BY_ID["develop"], "EP001")
                self.assertFalse(g["ok"])
                self.assertTrue(any("尚未拆解" in r for r in g["reasons"]), g["reasons"])
                self.assertEqual(mp.read_bytes(), before)

    def test_rolling_extend_preserves_locked_and_scaffolds_new_eps(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(
                    root, planned=100, chapters=20, extracts=5,
                    episodes={
                        "EP001": {"develop": {"status": "passed"}},
                        "EP002": {},
                    },
                )
                proj.scaffold("EP001")
                proj.scaffold("EP002")
                _write_official_map(proj, [_rec("EP001", "第1章"), _rec("EP002", "第2-3章")])

                # ch4、ch5 已新拆（last_end=3 < max_done=5）→ 再跑 develop 触发 extend
                _, stats = build_prompt(
                    BY_ID["develop"], load_skill_for(BY_ID["develop"]), proj, "EP001", ""
                )
                self.assertTrue(stats.get("map_required"), "有新拆原文时应进入滚动延展模式")

                # 模型试图把已锁定的 EP001 区间从第1章改成第1-2章，系统必须强制保留第1章
                new_recs = [
                    _rec("EP001", "第1-2章"),
                    _rec("EP002", "第2-3章"),
                    _rec("EP003", "第4-5章"),
                ]
                proj.write_doc(BY_ID["develop"], "EP001", _combined(MAIN_OUTLINE, _jsonl(new_recs)))
                g = proj.gate(BY_ID["develop"], "EP001")
                self.assertTrue(g["ok"], g["reasons"])
                spans = episode_map.episode_spans_map(proj.path)
                self.assertEqual(spans["EP001"], (1, 1))
                self.assertEqual(spans["EP002"], (2, 3))
                self.assertEqual(spans["EP003"], (4, 5))
                self.assertIn("EP003", proj.episodes(), "延展后应自动补建新集骨架")

    def test_preflight_blocks_broken_map_when_develop_not_planned(self):
        with tempfile.TemporaryDirectory() as d:
            root = pathlib.Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_proj(root, planned=100, extracts=5)
                # 地图：EP001 合法，第二行是坏 JSON（或区间重叠）
                p = episode_map.map_path(proj.path)
                p.write_text(
                    json.dumps(_rec("EP001", "第1章"), ensure_ascii=False) + '\n{"episode_id":"EP002",\n',
                    encoding="utf-8",
                )
                r = preflight.check(
                    proj, "EP001", {"stages": ["write"], "_quota_fn": lambda n: {"status": "unlimited"}},
                    probe_fn=lambda: {"ok": True, "models": []},
                )
                codes = [b.get("code") for b in r["blockers"]]
                self.assertIn("episode_map_invalid", codes, r["blockers"])
                self.assertFalse(r["ok"])


if __name__ == "__main__":
    unittest.main()
