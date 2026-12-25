"""全剧配乐（项目级 `music` 阶段 + `项目开发/配乐方案.md`）单元测试。

验证核心设计：配乐是贯穿整部剧的全局资产——
1. 解析与 lint：音乐总纲、五类显式类型、kind_bucket 桶映射、使用时机（非按集 SHOT 区间）；
2. 书级路径与跨集共享：写在项目级而非 `剧集/EPxxx/`，任一审过门禁其余集继承 passed；
3. 门禁与计划隔离：缺总纲或曲库不足 4 首拦截；默认自动连跑 plan 不含 music，点名才跑；
4. 流水线生成：点名 `music` 走 `short-drama-music` 技能并落盘到项目级文档，不碰分集视频提示词；
5. 导出包与交付：`_pack` 优先携带全剧曲库（`music_source == "book"`），未建时回退旧集内嵌稿；
   `delivery.report` 不再按集报配乐缺类，`impact` 不因子集区间变化把全剧配乐标 stale。
"""

import json
import pathlib
import tempfile
import unittest
from unittest import mock

from cdzl_drama import delivery, impact, lint, llm, music_prompts, pipeline
from cdzl_drama.project import DramaToolError, Project, build_prompt
from cdzl_drama.server import Handler
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"  # alice


def _entry(mid: str, title: str, kind: str, usage: str, bpm: int = 90) -> str:
    return (
        f"## {mid} · {title}\n"
        f"- 类型：{kind}\n"
        f"- 使用时机：{usage}\n"
        f"- 剧情作用：贯穿全剧的声音标识与情绪支点，服务主线人物弧光\n"
        f"- 情绪与乐器：冷峻克制转昂扬，D 小调，{bpm} BPM，钢琴动机与弦乐群铺底\n"
        f"- 禁用：人声哼唱、歌词、电子舞曲高频音色\n"
        f"### 可复制提示词\n"
        f"> 冷峻电影感配乐，小调，{bpm} BPM，独奏钢琴四音动机开场，弦乐群固定音型铺底渐强，"
        f"暖色铜管与定音鼓中后段推起，完整起承转合后干净收束回落，纯音乐、无人声，不要电子舞曲音色。\n"
    )


BOOK_DOC = (
    "# 全剧配乐方案\n\n"
    "## 音乐总纲\n"
    "全剧声音基调冷峻克制、暗藏热血。核心主题动机为下行四度接上行五度的四音 Leitmotif，"
    "以独奏钢琴与低音提琴呈现。主力乐器为钢琴、弦乐群、圆号与定音鼓，主色板 D 小调 88–120 BPM。"
    "日常对白戏坚持少铺乐与留白，集尾钩子统一用主题动机变奏收束；片头片尾用完整主题版本。\n\n"
    + "\n".join([
        _entry("MUSIC-01", "主题曲《逆光而行》", "主题曲", "片头全曲、片尾曲与季末高潮主题完整再现", 92),
        _entry("MUSIC-02", "角色主题《孤勇》", "角色主题", "主角登场、独自扛下重压或做出关键抉择时", 84),
        _entry("MUSIC-03", "情绪配乐《暗流涌动》", "情绪配乐", "悬疑对峙、暗线布局与真相未明前的压抑段落", 108),
        _entry("MUSIC-04", "情绪配乐《破晓反击》", "情绪配乐", "主角反击、局势逆转与热血高燃段落", 124),
        _entry("MUSIC-05", "转场音乐《钩子尾音》", "转场音乐", "集尾悬念反转收束、场景快切与时空跳转桥接", 116),
        _entry("MUSIC-06", "插曲《旧信》", "插曲", "回忆杀与情感告白段落的无词哼唱感纯器乐插曲", 76),
    ])
)


def _make_project(root: pathlib.Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "全剧配乐测试", "format": {"episode_count": 3}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / ".cdzl-drama.json").write_text(
            json.dumps({
                "id": "demo", "title": "全剧配乐测试", "brief": {},
                "episodes": {"EP001": {}, "EP002": {}, "EP003": {}}, "comfy": {},
            }, ensure_ascii=False),
            encoding="utf-8",
        )
    with bind_workspace(root, HEADER):
        return Project.load("demo")


def _checks_without_structural():
    """只屏蔽外部官方脚本与 lint 细则，保留真实 `_structural_checks`（总纲/条目数检查）。"""
    return (
        patch_official(),
        mock.patch.object(lint, "lint", side_effect=lambda *a, **k: lint.LintResult()),
        mock.patch("cdzl_drama.memory.check_consistency", return_value={"items": []}),
        mock.patch("cdzl_drama.episode_map.gate_issues", return_value=[]),
    )


def patch_official():
    return mock.patch.object(Project, "official_gate", side_effect=DramaToolError("test skip official"))


def _start_all(patches):
    for p in patches:
        p.start()


def _stop_all(patches):
    for p in reversed(patches):
        p.stop()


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


def _sse_payload(text: str) -> bytes:
    body = (
        "data: " + json.dumps(
            {"choices": [{"delta": {"content": text}, "finish_reason": None}]}, ensure_ascii=False
        ) + "\n\n"
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
        "data: [DONE]\n\n"
    )
    return body.encode("utf-8")


class MusicBookParseAndCheckTest(unittest.TestCase):
    def test_overview_and_five_kind_buckets(self):
        overview = music_prompts.parse_overview(BOOK_DOC)
        self.assertIn("Leitmotif", overview)
        self.assertNotIn("MUSIC-01", overview)

        entries = music_prompts.parse(BOOK_DOC)
        self.assertEqual(len(entries), 6)
        self.assertEqual(entries[0]["id"], "MUSIC-01")  # 编号不带 EP 集号
        self.assertEqual(entries[1]["kind"], "角色主题")
        self.assertEqual(entries[2]["usage"], "悬疑对峙、暗线布局与真相未明前的压抑段落")
        self.assertEqual(entries[5]["kind_bucket"], "插曲")

        # 旧类名与新类名映射到五类桶
        self.assertEqual(music_prompts._kind_bucket("背景音乐"), "情绪配乐")
        self.assertEqual(music_prompts._kind_bucket("过渡音乐"), "转场音乐")

        issues = music_prompts.check(BOOK_DOC, book=True)
        self.assertEqual(issues, [], [i.message for i in issues])

        # 使用时机误写单集 SHOT 区间只给温和 warning，不拦
        bad_usage = BOOK_DOC.replace("片头全曲、片尾曲与季末高潮主题完整再现", "SHOT-EP001-001 至 SHOT-EP001-003")
        w_ids = {i.id for i in music_prompts.check(bad_usage, book=True)}
        self.assertIn("MU-003", w_ids)
        self.assertTrue(all(i.level == "warning" for i in music_prompts.check(bad_usage, book=True)))

        # 旧英文配乐提示词只给中文提示 warning（MU-008），不硬拦门禁
        import re as _re
        en_doc = _re.sub(
            r"> [^\n]+",
            "> Dark cinematic score, minor key, 92 bpm, solo piano motif, strings ostinato, "
            "warm brass swell, clean resolved ending, instrumental, no vocals, no drums.",
            BOOK_DOC,
        )
        en_warns = music_prompts.check(en_doc, book=True)
        self.assertTrue(any(i.id == "MU-008" for i in en_warns))
        self.assertTrue(all(i.level == "warning" for i in en_warns))


class MusicBookStageAndGateTest(unittest.TestCase):
    def test_book_rel_shared_path_and_cross_episode_inheritance(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = _make_project(pathlib.Path(tmp))
            st = BY_ID["music"]
            self.assertTrue(st.optional)
            self.assertEqual(st.book_rel, "项目开发/配乐方案.md")
            self.assertEqual(st.skill, "short-drama-music")

            proj.write_doc(st, "EP002", BOOK_DOC)
            shared = proj.path / "项目开发" / "配乐方案.md"
            self.assertTrue(shared.is_file())
            self.assertFalse((proj.ep_dir("EP001") / "配乐方案.md").exists())
            # 任意一集读到的都是同一份
            self.assertEqual(proj.read_doc(st, "EP001"), BOOK_DOC)
            self.assertEqual(proj.read_doc(st, "EP003"), BOOK_DOC)

            # 未过门禁前其它集不继承 passed；EP002 过门禁后其余集直接继承
            self.assertNotIn("music", proj.passed("EP001"))
            patches = _checks_without_structural()
            _start_all(patches)
            try:
                g = proj.gate(st, "EP002")
            finally:
                _stop_all(patches)
            self.assertTrue(g["ok"], g)
            proj.meta["episodes"]["EP002"]["music"]["status"] = "passed"
            proj.save()
            self.assertIn("music", proj.passed("EP001"))
            self.assertIn("music", proj.passed("EP003"))

            # 覆盖写前自动留版本快照（历史快照按写入集目录归档）
            proj.write_doc(st, "EP001", BOOK_DOC.replace("逆光而行", "逐光而行"))
            self.assertTrue(proj.list_versions(st, "EP001"))
            # 内容本身仍是全剧共享的一份
            self.assertEqual(proj.read_doc(st, "EP003"), proj.read_doc(st, "EP001"))

    def test_gate_blocks_missing_overview_or_too_few_entries(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = _make_project(pathlib.Path(tmp))
            st = BY_ID["music"]
            patches = _checks_without_structural()
            _start_all(patches)
            try:
                # 缺「音乐总纲」小节 → 结构 blocker
                no_overview = BOOK_DOC.replace("## 音乐总纲", "## 配乐基调")
                proj.write_doc(st, "EP001", no_overview)
                g1 = proj.gate(st, "EP001")
                self.assertFalse(g1["ok"])
                self.assertTrue(any("音乐总纲" in r for r in g1["reasons"]), g1["reasons"])

                # 只有 2 首 MUSIC- → 不足 min_entries=4
                short_doc = "# 全剧配乐方案\n\n## 音乐总纲\n" + "基调说明。" * 60 + "\n\n" + "\n".join([
                    _entry("MUSIC-01", "主题曲《A》", "主题曲", "片头"),
                    _entry("MUSIC-02", "情绪配乐《B》", "情绪配乐", "铺底"),
                ])
                proj.write_doc(st, "EP001", short_doc)
                g2 = proj.gate(st, "EP001")
                self.assertFalse(g2["ok"])
                self.assertTrue(any("至少需要 4 条" in r for r in g2["reasons"]), g2["reasons"])

                # 合格全剧稿 → 通过且不需要先完成剧本/分镜/视频提示词
                proj.write_doc(st, "EP001", BOOK_DOC)
                g3 = proj.gate(st, "EP001")
            finally:
                _stop_all(patches)
            self.assertTrue(g3["ok"], g3)

    def test_video_prompts_music_note_and_impact_isolation(self):
        s_music = BY_ID["music"]
        s_vp = BY_ID["video-prompts"]
        self.assertNotIn("music", s_vp.deps)
        # 分集地图变化影响分集文档，但不应把全剧配乐标 stale
        src = impact.__file__ or ""
        self.assertTrue(src)
        with open(src, encoding="utf-8") as f:
            code = f.read()
        self.assertIn('s.id not in ("analyze", "music")', code)


class MusicBookPipelineAndExportTest(unittest.TestCase):
    def test_default_plan_excludes_music_but_explicit_stage_runs_it(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = _make_project(pathlib.Path(tmp))
            default_plan = pipeline.plan(proj, "EP001", include_optional=False)
            full_plan = pipeline.plan(proj, "EP001", include_optional=True)
            self.assertNotIn("music", default_plan)
            self.assertNotIn("music", full_plan)  # 非白名单 optional 阶段默认不进自动计划

            seen_skills = []

            def fake_post(messages, **kw):
                seen_skills.append("called")
                return _FakeResp(_sse_payload(BOOK_DOC))

            with mock.patch.object(llm, "_post", side_effect=fake_post), \
                 mock.patch("cdzl_drama.pipeline.after_stage_pass", lambda *a, **k: None):
                evs = list(pipeline.run(proj, "EP002", mode="step", stage_id="music"))

            done = [p for e, p in evs if e == "pipeline_done"][-1]
            # step 模式单步过门禁后进入 awaiting 等用户确认继续（不会顺手去跑分集必需阶段）
            self.assertIn(done["status"], ("done", "awaiting"), done)
            self.assertEqual(done.get("ran"), ["music"], done)
            self.assertTrue(seen_skills)
            # 落盘在项目级，不在分集目录
            self.assertTrue((proj.path / "项目开发" / "配乐方案.md").is_file())
            self.assertFalse((proj.ep_dir("EP002") / "配乐方案.md").exists())
            self.assertEqual(proj.read_doc(BY_ID["music"], "EP001").strip(), BOOK_DOC.strip())

    def test_pack_and_delivery_prefer_book_music_then_fallback_legacy(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = _make_project(pathlib.Path(tmp))
            # 旧稿：EP001 视频提示词里内嵌了一条 MUSIC
            legacy_vp = (
                "## MOTION-EP001-01 · 镜头1\n- 分镜：SHOT-EP001-01\n- 时长：3\n"
                "### 可复制提示词\n> a man walks into a room, cinematic\n\n"
                + _entry("MUSIC-EP001-01", "旧片头曲", "主题曲", "旧区间")
            )
            proj.write_doc(BY_ID["video-prompts"], "EP001", legacy_vp)

            # 未建全剧文档 → status 回退旧稿汇集，_pack 用 episode_legacy
            st_empty = music_prompts.status(proj)
            self.assertFalse(st_empty["exists"])
            self.assertTrue(st_empty["from_legacy"])
            self.assertEqual(st_empty["count"], 1)
            pack_legacy = Handler._pack(None, proj, "EP001")
            self.assertEqual(pack_legacy["music_source"], "episode_legacy")
            self.assertEqual(pack_legacy["counts"]["videos"], 1)
            self.assertEqual(pack_legacy["counts"]["music"], 1)
            rep_legacy = delivery.report(proj)
            self.assertFalse(rep_legacy["totals"]["project_music_ready"])
            self.assertEqual(rep_legacy["totals"]["music_incomplete_episodes"], 0)
            for ep_row in rep_legacy["episodes"]:
                self.assertEqual(ep_row["music_missing_kinds"], [])

            # 建好全剧文档 → status / _pack / delivery 全部走全剧曲库
            proj.write_doc(BY_ID["music"], "EP001", BOOK_DOC)
            ms = music_prompts.status(proj, "EP003")
            self.assertTrue(ms["exists"])
            self.assertFalse(ms["from_legacy"])
            self.assertEqual(ms["count"], 6)
            self.assertEqual(ms["by_kind"]["情绪配乐"], 2)
            self.assertIn("Leitmotif", ms["overview"])

            pack_book = Handler._pack(None, proj, "EP001")
            self.assertEqual(pack_book["music_source"], "book")
            self.assertEqual(pack_book["counts"]["music"], 6)
            self.assertEqual(pack_book["counts"]["videos"], 1)
            for m in pack_book["music"]:
                self.assertEqual(m["scope"], "project")
                self.assertEqual(m["doc_rel"], "项目开发/配乐方案.md")
                self.assertNotIn("EP", m["id"])

            rep_book = delivery.report(proj)
            self.assertTrue(rep_book["totals"]["project_music_ready"])
            self.assertEqual(rep_book["totals"]["project_music_count"], 6)
            for ep_row in rep_book["episodes"]:
                self.assertEqual(ep_row["music_count"], 6)
                self.assertEqual(ep_row["music_scope"], "project")
                self.assertEqual(ep_row["music_missing_kinds"], [])


if __name__ == "__main__":
    unittest.main()
