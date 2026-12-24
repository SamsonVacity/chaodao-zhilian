"""原著拆章 → 分集地图闭环：索引路径、空区间阻断、按集区间投喂、锁定与 stale 联动。"""

import json
import tempfile
import unittest
from pathlib import Path

from cdzl_drama import episode_map, impact, source_extract
from cdzl_drama.project import Project, build_prompt, load_skill_for
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


def _rec(ep: str, span: str) -> dict:
    return {
        "episode_id": ep,
        "title": f"{ep} 标题",
        "goal": "本集目标",
        "hook": "开场钩子",
        "conflict": "冲突阻力",
        "turn": "局势转折",
        "climax": "高潮兑现",
        "ending_hook": "集尾悬念",
        "handoff_state": "交接事实",
        "setup_payoff": ["F1 埋下"],
        "locations": ["仓库"],
        "characters": ["主角"],
        "chapter_range": span,
    }


def _write_map(proj: Project, recs: list) -> None:
    p = episode_map.map_path(proj.path)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(
        "\n".join(json.dumps(r, ensure_ascii=False) for r in recs) + "\n",
        encoding="utf-8",
    )


def _make_project(root: Path, brief=None, episodes=None, chapters: int = 10, extracts: int = 0) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text("{}", encoding="utf-8")
        (folder / ".cdzl-drama.json").write_text(
            json.dumps({
                "id": "demo",
                "title": "演示",
                "brief": brief or {"episode_count": 2, "target_seconds": 60},
                "episodes": episodes if episodes is not None else {"EP001": {}, "EP002": {}},
                "comfy": {},
            }, ensure_ascii=False),
            encoding="utf-8",
        )
        if chapters:
            sa = folder / "项目开发" / "source-analysis"
            ch = sa / "chapters"
            ch.mkdir(parents=True)
            idx = {
                "source": {"artifact": "演示原著.txt"},
                "chapters": [{"sequence": i, "source_number": i, "title": f"第{i}章"} for i in range(1, chapters + 1)],
            }
            # 故意只写真实位置（source-analysis/_index.json），项目根不放 —— 验证路径修复
            (sa / "_index.json").write_text(json.dumps(idx, ensure_ascii=False), encoding="utf-8")
            for i in range(1, extracts + 1):
                (ch / f"ch-{i}-extract.md").write_text(
                    f"# ch-{i} 第{i}章\n\n## 概要\n第{i}章概要\n\n## 情节点\nP1 行动 | 事件{i} | 涉及：甲 | 功能：变局\n",
                    encoding="utf-8",
                )
        return Project.load("demo")


class MapPathAndValidationTest(unittest.TestCase):
    def test_index_in_source_analysis_and_official_stderr_parsed(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10)
                self.assertEqual(episode_map.load_novel_seqs(proj.path), list(range(1, 11)))
                self.assertFalse((proj.path / "_index.json").exists())
                # 集号倒退是官方 check-map 的 problems，且官方退出码 1 时把 JSON 打到 stderr
                text = "\n".join(json.dumps(r, ensure_ascii=False) for r in [
                    _rec("EP002", "第1-3章"), _rec("EP001", "第4-6章"),
                ])
                off = episode_map._official_check(proj, text)
                self.assertIsNotNone(off, "官方 check-map 失败时的 stderr JSON 不应被吞掉")
                self.assertFalse(off["valid"])
                self.assertTrue(off["problems"])

    def test_empty_chapter_range_invalid_and_prompt_regenerates(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10, extracts=2)
                _write_map(proj, [_rec("EP001", ""), _rec("EP002", "")])
                st = episode_map.status(proj)
                self.assertTrue(st["present"])
                self.assertFalse(st["valid"])
                self.assertFalse(st["matches_plan"])
                self.assertTrue(any("缺少原著章节区间" in p for p in st["problems"]))
                msgs, stats = build_prompt(BY_ID["develop"], load_skill_for(BY_ID["develop"]), proj, "EP001", "")
                self.assertTrue(stats.get("map_required"))
                self.assertIn(episode_map.BEGIN, msgs[-1]["content"])
                self.assertIn("当前地图未通过门禁的原因", msgs[-1]["content"])
                self.assertNotIn("不要输出 <<<EPISODE_MAP_JSONL>>> 区块", msgs[-1]["content"])

    def test_status_items_candidates_and_extract_impact(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10, extracts=2)
                _write_map(proj, [_rec("EP001", "第1-3章"), _rec("EP002", "第4-5章")])
                cand_path = proj.path / "项目开发/source-analysis/episode-candidates.jsonl"
                cand_path.write_text(json.dumps({
                    "candidate_id": "CAND-01", "chapter_range": "ch-1–ch-3",
                    "screen_judgement": "screen_ready", "promise_paid": "开局觉醒",
                    "exit_pressure": "反派追杀", "payoffs": ["PAY-1"],
                }, ensure_ascii=False) + "\n", encoding="utf-8")
                st_ex = source_extract._default_state()
                st_ex.update({"status": "done", "done": [1, 2]})
                source_extract._save(proj.path, st_ex)

                st = episode_map.status(proj)
                self.assertTrue(st["valid"], st["problems"])
                it0, it1 = st["items"]
                self.assertEqual((it0["start"], it0["end"], it0["done"]), (1, 3, 2))
                self.assertEqual(it0["missing"], [3])
                self.assertEqual((it1["done"], it1["missing"]), (0, [4, 5]))
                self.assertEqual(st["chapter_episode"]["2"], "EP001")
                self.assertEqual(st["chapter_episode"]["5"], "EP002")
                self.assertEqual(len(st["candidates_list"]), 1)
                self.assertEqual(st["candidates_list"][0]["candidate_id"], "CAND-01")
                self.assertEqual(st["extract_impact"]["affected_episodes"], ["EP001"])


class RangeContextAndGateTest(unittest.TestCase):
    def test_episode_extract_context_and_write_block(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10, extracts=2)
                _write_map(proj, [_rec("EP001", "第1-3章"), _rec("EP002", "第4-5章")])
                # EP001 缺 ch-3，写剧本应被拦截并带「拆解」提示
                br = proj.block_reason(BY_ID["write"], "EP001")
                self.assertIsNotNone(br)
                self.assertIn("拆解", br)
                self.assertIn("ch-3", br)
                self.assertFalse(proj.can_run(BY_ID["write"], "EP001"))

                # 区间提取只含 ch-1、ch-2，不含 ch-4，且写明禁止透支第 4 章
                ctx, stats = proj.episode_extract_context("EP001")
                self.assertIn("### ch-1 逐章提取", ctx)
                self.assertIn("### ch-2 逐章提取", ctx)
                self.assertNotIn("### ch-3 逐章提取", ctx)
                self.assertIn("严禁透支第 4 章", ctx)
                self.assertEqual(stats["ep_extract_count"], 2)
                self.assertEqual(stats["ep_extract_missing"], [3])

                msgs, _ = build_prompt(BY_ID["write"], load_skill_for(BY_ID["write"]), proj, "EP001", "")
                self.assertIn("本集原著区间素材", msgs[-1]["content"])
                self.assertIn("严禁透支第 4 章", msgs[-1]["content"])

                # 补拆 ch-3 后解锁；无原著索引项目不拦截
                (proj.path / "项目开发/source-analysis/chapters/ch-3-extract.md").write_text(
                    "# ch-3 第3章\n\n## 情节点\nP1 行动 | 事件3 | 涉及：甲 | 功能：变局\n",
                    encoding="utf-8",
                )
                self.assertIsNone(proj.block_reason(BY_ID["write"], "EP001"))
                proj.meta["episodes"]["EP001"]["develop"] = {"status": "passed"}
                proj.save()
                self.assertTrue(proj.can_run(BY_ID["write"], "EP001"))

        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=0)
                _write_map(proj, [_rec("EP001", ""), _rec("EP002", "")])
                self.assertIsNone(proj.block_reason(BY_ID["write"], "EP001"))


class MapLockAndStaleTest(unittest.TestCase):
    def test_lock_preserves_span_manual_edit_marks_stale(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10, extracts=6)
                proj.ep_dir("EP001").mkdir(parents=True, exist_ok=True)
                (proj.ep_dir("EP001") / "分集大纲.md").write_text("# 分集大纲\nEP001", encoding="utf-8")
                (proj.ep_dir("EP001") / "剧本.md").write_text("# 剧本\nEP001 剧本", encoding="utf-8")
                _write_map(proj, [_rec("EP001", "第1-3章"), _rec("EP002", "第4-6章")])
                for sid in ("develop", "write"):
                    proj.meta["episodes"]["EP001"][sid] = {"status": "passed"}
                proj.save()
                self.assertEqual(episode_map.locked_spans(proj), {"EP001": (1, 3)})

                # 模型重跑输出试图把 EP001 改成第1-1章：write_map 强制保留锁定区间
                main = "# 分集大纲\n\n## 分集\n" + "纲" * 620
                new_block = "\n".join(json.dumps(r, ensure_ascii=False) for r in [
                    _rec("EP001", "第1-1章"), _rec("EP002", "第4-5章"),
                ])
                proj.write_doc(
                    BY_ID["develop"], "EP002",
                    f"{main}\n\n{episode_map.BEGIN}\n{new_block}\n{episode_map.END}\n",
                )
                # 暂存阶段正式地图尚未改动（仍是 1-3 / 4-6）
                self.assertEqual(episode_map.episode_spans_map(proj.path)["EP002"], (4, 6))
                g = proj.gate(BY_ID["develop"], "EP002")
                self.assertTrue(g["ok"], g["reasons"])
                spans = episode_map.episode_spans_map(proj.path)
                self.assertEqual(spans["EP001"], (1, 3))
                self.assertEqual(spans["EP002"], (4, 5))

                # 手动改锁定区间不带 unlock → 409
                with self.assertRaises(episode_map.MapEditError) as ctx:
                    episode_map.update_episode_range(proj, "EP001", "第1-2章", unlock=False)
                self.assertEqual(ctx.exception.code, 409)

                # 带 unlock → 写入新区间、自动标 develop/write 为 stale、并重新锁定
                res = episode_map.update_episode_range(proj, "EP001", "第1-2章", unlock=True)
                self.assertTrue(res["ok"])
                self.assertTrue(episode_map.is_ep_locked(proj, "EP001"))
                self.assertEqual(episode_map.episode_spans_map(proj.path)["EP001"], (1, 2))
                ev = impact.evaluate(proj, "EP001")
                self.assertIn("develop", ev["stale"])
                self.assertIn("write", ev["stale"])
                self.assertIn("write", ev["upstream_stale"])
                self.assertTrue(ev["details"]["write"]["map_changed"])

                # 清除标记、写入当前区间哈希基线 → 不再 stale；再手改 jsonl 文件 → 哈希比对捕获
                for sid in ("develop", "write"):
                    rec = proj.meta["episodes"]["EP001"][sid]
                    rec.pop("map_span_stale", None)
                    rec.pop("map_stale_reason", None)
                    rec["map_span_hash"] = episode_map.span_hash_for(proj, "EP001")
                self.assertEqual(impact.evaluate(proj, "EP001")["stale"], [])
                _write_map(proj, [_rec("EP001", "第2-3章"), _rec("EP002", "第4-5章")])
                ev2 = impact.evaluate(proj, "EP001")
                self.assertIn("write", ev2["stale"])
                self.assertIn("分集地图", " ".join(ev2["details"]["write"]["reasons"]))

    def test_unlock_ranges_all(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = _make_project(root, chapters=10)
                _write_map(proj, [_rec("EP001", "第1-3章"), _rec("EP002", "第4-6章")])
                proj.meta["episodes"]["EP001"]["develop"] = {"status": "passed"}
                proj.meta["episodes"]["EP002"]["develop"] = {"status": "passed"}
                proj.save()
                self.assertEqual(len(episode_map.locked_spans(proj)), 2)
                episode_map.unlock_ranges(proj, all_flag=True)
                self.assertEqual(episode_map.locked_spans(proj), {})
                self.assertTrue(episode_map.episode_spans_map(proj.path))


if __name__ == "__main__":
    unittest.main()
