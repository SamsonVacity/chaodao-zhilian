"""P0 功能测试：影响传播 / 配乐提示词文本 / 图片绑定与自检 / 开跑体检（Preflight）。

只验证纯代码与本地状态，不联网、不调用真实模型、不触碰工作区外的目录。
"""

import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import PropertyMock, patch

from cdzl_drama import images, impact, lint, music_prompts, pipeline, preflight, skills
from cdzl_drama.config import config
from cdzl_drama.project import DramaToolError, Project, build_prompt
from cdzl_drama.server import Handler
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"  # alice

MUSIC_SAMPLE = """## MUSIC-EP001-01 · 主题曲《逆光而行》
- 区间：SHOT-EP001-001 至 SHOT-EP001-003（约 15s）
- 剧情作用：片头主题动机，点出主角逆袭复仇
- 情绪与乐器：冷峻转昂扬，低音大提琴持续音，90 BPM
- 禁用：人声哼唱、电子舞曲高频音色
### 可复制提示词
> Dark cinematic theme, restrained minor key, 90 bpm, low cello ostinato, analog synth pad, brass swell, instrumental, no vocals.

## MUSIC-EP001-02 · 背景音乐《暗流》
- 区间：SHOT-EP001-004 至 SHOT-EP001-008
- 剧情作用：背景铺底，悬疑对峙
- 情绪与乐器：紧张压抑，弦乐颤音与低音脉冲，110 BPM
- 禁用：旋律过满抢对白、歌词
### 可复制提示词
> Tense suspense underscore, dark atmosphere, 110 bpm, tremolo strings, low pulse, sparse, instrumental, no vocals.
"""


def make_project(root: Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "演示", "format": {"episode_count": 1}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {"id": "demo", "title": "演示", "brief": {}, "episodes": {"EP001": {}}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
    with bind_workspace(root, HEADER):
        return Project.load("demo")


def fake_checks_ok():
    """屏蔽外部官方脚本 / lint 细则，让 Project.gate 专注测自身记账与 MUSIC 合并逻辑。"""
    return (
        patch.object(Project, "official_gate", side_effect=DramaToolError("test skip official")),
        patch.object(lint, "lint", side_effect=lambda *a, **k: lint.LintResult()),
        patch.object(Project, "_structural_checks", return_value=[]),
        patch("cdzl_drama.memory.check_consistency", return_value={"items": []}),
        patch("cdzl_drama.episode_map.gate_issues", return_value=[]),
    )


class ImpactAndPipelineTest(unittest.TestCase):
    def test_gate_records_hashes_and_propagates_upstream_only(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER):
            proj = make_project(Path(tmp))
            ep = "EP001"
            proj.write_doc(BY_ID["develop"], ep, "# 分集大纲\n" + "第一集：主角重生，立誓复仇。" * 20)
            proj.write_doc(BY_ID["write"], ep, "# 剧本\n" + "EP001-SC001 夜 内 客厅\n主角推门而入。" * 20)
            patches = fake_checks_ok()
            for p in patches:
                p.start()
            try:
                g1 = proj.gate(BY_ID["develop"], ep)
                g2 = proj.gate(BY_ID["write"], ep)
            finally:
                for p in reversed(patches):
                    p.stop()
            self.assertTrue(g1["ok"], g1)
            self.assertTrue(g2["ok"], g2)
            rec_w = proj.meta["episodes"][ep]["write"]
            self.assertIn("own_hash", rec_w)
            self.assertIn("develop", rec_w.get("input_hashes", {}))

            ev0 = impact.evaluate(proj, ep)
            self.assertEqual(ev0["stale"], [])
            self.assertEqual(proj.states(ep)["write"], "passed")

            # 1) 人工改了本阶段文档：own_modified，不进 upstream_stale，不自动重跑覆盖
            proj.write_doc(BY_ID["develop"], ep, "# 分集大纲\n" + "改后大纲：主角改行当神探。" * 20)
            ev1 = impact.evaluate(proj, ep)
            self.assertIn("develop", ev1["own_modified"])
            self.assertIn("write", ev1["upstream_stale"])
            # passed() 语义不动，下游 can_run 不被硬锁
            self.assertIn("write", proj.passed(ep))
            self.assertTrue(proj.can_run(BY_ID["write"], ep))
            self.assertEqual(proj.states(ep)["write"], "stale")
            self.assertIn("write", pipeline.plan(proj, ep))
            self.assertNotIn("develop", pipeline.plan(proj, ep))
            self.assertEqual(pipeline._pick(proj, ep, False).id, "write")

            # 2) 单独手改 write 自身，不再重跑它（own_modified only 不进自动计划）
            proj2_dir = Path(tmp) / "case2"
            proj2_dir.mkdir()
            proj2 = make_project(proj2_dir)
            proj2.write_doc(BY_ID["develop"], ep, "# 大纲\n" + "大纲内容" * 50)
            proj2.write_doc(BY_ID["write"], ep, "# 剧本\n" + "剧本正文" * 80)
            patches = fake_checks_ok()
            for p in patches:
                p.start()
            try:
                proj2.gate(BY_ID["develop"], ep)
                proj2.gate(BY_ID["write"], ep)
            finally:
                for p in reversed(patches):
                    p.stop()
            proj2.write_doc(BY_ID["write"], ep, "# 剧本\n" + "用户手改后的剧本" * 80)
            self.assertIn("write", impact.evaluate(proj2, ep)["own_modified"])
            self.assertNotIn("write", pipeline.plan(proj2, ep))
            picked = pipeline._pick(proj2, ep, False)
            self.assertTrue(picked is None or picked.id != "write")
            # 手改稿只跑门禁即可确认新版、清掉 stale
            patches = fake_checks_ok()
            for p in patches:
                p.start()
            try:
                self.assertTrue(proj2.gate(BY_ID["write"], ep)["ok"])
            finally:
                for p in reversed(patches):
                    p.stop()
            self.assertEqual(impact.evaluate(proj2, ep)["stale"], [])


class MusicPromptsTest(unittest.TestCase):
    def test_parse_lint_and_official_checker_accepts_music(self):
        doc = MUSIC_SAMPLE
        entries = music_prompts.parse(doc)
        self.assertEqual(len(entries), 2)
        self.assertEqual(entries[0]["kind"], "主题曲")
        self.assertEqual(entries[1]["kind"], "背景音乐")
        self.assertIn("cello", entries[0]["prompt"])

        # 缺「插曲 / 过渡音乐」只给 warning，不拦门禁
        sb_text = "\n".join(f"## SHOT-EP001-00{i}" for i in range(1, 9))
        issues = music_prompts.check(doc, sb_text)
        self.assertTrue(all(i.level == "warning" for i in issues))
        ids = {i.id for i in issues}
        self.assertIn("MU-005", ids)
        self.assertNotIn("MU-003", ids)  # 区间引用的 SHOT 都存在

        # 官方 checker 对按规范写的 MUSIC 条目不报错
        root = skills.skills_root() / "short-drama" / "scripts"
        checker = root / "creator_markdown_check.py"
        if not checker.is_file():
            self.skipTest("官方 checker 脚本不在本机")
        with tempfile.TemporaryDirectory() as tmp:
            p = Path(tmp)
            # 官方 checker 接受最小视频提示词目录（--partial 跳过缺文档短路）
            (p / "视频提示词.md").write_text(doc, encoding="utf-8")
            (p / "short-drama.json").write_text(
                json.dumps({"title": "测试", "format": {"episode_count": 1}}), encoding="utf-8"
            )
            r = subprocess.run(
                [sys.executable, str(checker), str(p), "--project-root", str(p), "--partial"],
                capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=60,
            )
            combined = (r.stdout or "") + (r.stderr or "")
            music_err_lines = [
                ln for ln in combined.splitlines()
                if "ERROR" in ln.upper() and "MUSIC" in ln
            ]
            self.assertEqual(music_err_lines, [], f"官方 checker 对 MUSIC 报错：{music_err_lines}\n{combined}")

    def test_prompt_note_included_in_video_stage_prompt(self):
        # 新契约：配乐是全剧资产，video-prompts 提示词明确禁止附 MUSIC-*；
        # 全剧 music 阶段则注入专属 book_prompt_note 与剧情上下文。
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER):
            proj = make_project(Path(tmp))
            vp_note = music_prompts.vp_no_music_note()
            self.assertIn("MUSIC-", vp_note)
            self.assertIn("不要", vp_note)
            book_note = music_prompts.book_prompt_note()
            self.assertIn("MUSIC-01", book_note)
            self.assertIn("纯音乐、无人声", book_note)
            # 歌词纪律分类型：主题曲允许人声，其余四类仍纯音乐（森哥 2026-12-26 拍板）
            self.assertIn("允许人声", book_note)
            self.assertIn("角色主题/情绪配乐/插曲/转场音乐", book_note)
            self.assertIn("简体中文", book_note)
            self.assertIn("音乐总纲", book_note)
            # build_prompt 需要技能对象，用轻量桩代替
            class FakeSkill:
                def body(self):
                    return "技能正文"

                def digest(self):
                    return "abc123abc123"

                def pick_references_with_report(self, *a, **k):
                    return [], []

                def pick_references(self, *a, **k):
                    return []

            with bind_workspace(Path(tmp), HEADER):
                msgs, _ = build_prompt(BY_ID["video-prompts"], FakeSkill(), proj, "EP001", "")
            text = "\n".join(str(m.get("content") or "") for m in msgs)
            self.assertIn("配乐不在本文件编写", text)
            self.assertNotIn("MUSIC-EP001-01", text)

            with bind_workspace(Path(tmp), HEADER):
                msgs_b, _ = build_prompt(BY_ID["music"], FakeSkill(), proj, "EP001", "")
            text_b = "\n".join(str(m.get("content") or "") for m in msgs_b)
            self.assertIn("全剧配乐方案", text_b)
            self.assertIn("项目开发/配乐方案.md", text_b)

    def test_gate_merges_music_warnings_without_blocking(self):
        # 新契约：纯 MOTION（不含 MUSIC-）的《视频提示词.md》不再产生配乐缺失噪音警告；
        # 但旧稿若仍内嵌了 MUSIC-*，其格式 warning 仍会合并进 warnings 且不拦通过。
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER):
            proj = make_project(Path(tmp))
            ep = "EP001"
            vp = BY_ID["video-prompts"]
            patches = fake_checks_ok()
            for p in patches:
                p.start()
            try:
                proj.write_doc(vp, ep, "# 视频提示词\n" + "## MOTION-EP001-01 · 镜头1\nMOTION 正文内容。\n" * 40)
                g_clean = proj.gate(vp, ep)
                self.assertTrue(g_clean["ok"], g_clean)
                self.assertFalse(any("配乐" in w or "MUSIC" in w for w in g_clean["warnings"]), g_clean["warnings"])

                proj.write_doc(vp, ep, "# 视频提示词\n" + "MOTION 正文内容。\n" * 60 + "\n" + MUSIC_SAMPLE)
                g_legacy = proj.gate(vp, ep)
            finally:
                for p in reversed(patches):
                    p.stop()
            self.assertTrue(g_legacy["ok"], g_legacy)  # MUSIC 格式问题只警告不拦截
            self.assertTrue(any("配乐" in w or "MUSIC" in w for w in g_legacy["warnings"]), g_legacy["warnings"])


class ImageBindingAndProbeTest(unittest.TestCase):
    def test_probe_and_test_image_and_binding_flow(self):
        # 1) 未配置图片模型 → no_config
        with patch.object(config, "image_model", ""):
            pr = images.probe()
            self.assertFalse(pr["ok"])
            self.assertEqual(pr["code"], "no_config")

        # 2) 网关模型列表不含图片模型 → model_not_listed + 候选猜测
        with patch.object(config, "image_model", "my-img-model"), \
             patch.object(config, "image_base_url", "http://gw/v1"), \
             patch.object(config, "image_api_key", "sk-x"), \
             patch.object(images, "_fetch_models", return_value=[{"id": "gpt-image-1"}, {"id": "qwen-max"}]):
            pr = images.probe()
            self.assertFalse(pr["ok"])
            self.assertEqual(pr["code"], "model_not_listed")
            self.assertTrue(any("image" in c for c in pr["image_candidates"]))

        # 3) 测试出图：纯内存 data_url，不落盘
        png = b"\x89PNG\r\n\x1a\nfakepng"
        with patch.object(images, "_require_ready"), \
             patch.object(images, "_call_one", return_value=png):
            t = images.test_image()
            self.assertTrue(t["ok"])
            self.assertTrue(t["data_url"].startswith("data:image/png;base64,"))

        # 4) confirm 自动绑定 + bind_saved 手工改绑/解绑 + entries 带 bound
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER):
            proj = make_project(Path(tmp))
            ep = "EP001"
            proj.write_doc(BY_ID["image-prompts"], ep, "## IMG-EP001-01 · 女主\n### 可复制提示词\n> girl portrait\n")
            gen_id = "20261215-120000-abcd"
            (proj.path / images.CAND_ROOT / gen_id).mkdir(parents=True)
            cdir = proj.path / images.CAND_ROOT / gen_id
            (cdir / "c0.png").write_bytes(png)
            (cdir / "meta.json").write_text(json.dumps({
                "gen_id": gen_id, "stage": "image-prompts", "ep": ep,
                "entry_id": "IMG-EP001-01", "prompt": "girl portrait",
                "items": [{"index": 0, "ok": True, "rel": f"{images.CAND_ROOT}/{gen_id}/c0.png"}],
            }), encoding="utf-8")
            r = images.confirm(proj, ep, gen_id, 0, "IMG-EP001-01", "image-prompts", "girl portrait")
            self.assertIsNotNone(r["binding"])
            saved_rel = r["image"]["rel"]
            self.assertTrue((proj.path / saved_rel).is_file())

            ent = images.entries(proj, ep, "image-prompts")["entries"]
            self.assertEqual(ent[0]["bound"]["rel"], saved_rel)

            # 解绑
            un = images.bind_saved(proj, ep, "IMG-EP001-01", "")
            self.assertTrue(un["removed"])
            self.assertIsNone(images.entries(proj, ep, "image-prompts")["entries"][0]["bound"])

            # 重新手工绑定 + 导出包携带 saved_image / bound_images
            images.bind_saved(proj, ep, "IMG-EP001-01", saved_rel)
            pack = Handler._pack(None, proj, ep)
            self.assertEqual(pack["images"][0]["saved_image"]["rel"], saved_rel)
            self.assertEqual(len(pack["bound_images"]), 1)

            # 不在图库里的 rel 拒绝绑定
            with self.assertRaises(images.ImageError):
                images.bind_saved(proj, ep, "IMG-EP001-01", "剧集/EP001/制作成果/images/not-exist.png")


class PreflightTest(unittest.TestCase):
    def test_preflight_blockers_warnings_and_estimate(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER):
            proj = make_project(Path(tmp))
            ep = "EP001"
            proj.write_doc(BY_ID["develop"], ep, "# 分集大纲\n" + "大纲" * 3000)

            with patch.object(type(config), "llm_configured", new_callable=PropertyMock, return_value=True), \
                 patch.object(config, "max_tokens_for", return_value=100):  # 上限故意调极小触发 token_tight
                r = preflight.check(proj, ep, {"mode": "auto", "stage": "develop"},
                                    probe_fn=lambda: {"ok": False, "error": "connection refused", "models": []})
            self.assertFalse(r["ok"])
            codes_b = {b["code"] for b in r["blockers"]}
            self.assertIn("model_unreachable", codes_b)
            codes_w = {w["code"] for w in r["warnings"]}
            self.assertIn("token_tight", codes_w)
            tight = next(w for w in r["warnings"] if w["code"] == "token_tight")
            self.assertGreater(tight["suggest"], tight["current"])
            self.assertIn("预计", r["summary_text"])
            self.assertGreater(r["estimate"]["est_output_tokens"], 0)

            # 模型未接入 → model_unconfigured
            with patch.object(type(config), "llm_configured", new_callable=PropertyMock, return_value=False):
                r2 = preflight.check(proj, ep, {"stage": "develop"},
                                     probe_fn=lambda: {"ok": False, "error": "no key"})
            self.assertTrue(any(b["code"] == "model_unconfigured" for b in r2["blockers"]))

            # 无 blocker/warning 且 steps>0 → ok
            with patch.object(type(config), "llm_configured", new_callable=PropertyMock, return_value=True), \
                 patch.object(config, "max_tokens_for", return_value=65536):
                r3 = preflight.check(proj, ep, {"stage": "develop"},
                                     probe_fn=lambda: {"ok": True, "models": [config.llm_model]})
            self.assertEqual(r3["blockers"], [])
            self.assertEqual(r3["warnings"], [])
            self.assertTrue(r3["ok"])
            self.assertEqual(r3["steps"], 1)


class AuditFixesTest(unittest.TestCase):
    def test_pack_separates_music_from_videos(self):
        from cdzl_drama.server import Handler

        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), HEADER):
                proj = make_project(Path(tmp))
                ep = "EP001"
                proj.write_doc(
                    BY_ID["video-prompts"], ep,
                    "## MOTION-EP001-01 · 镜头1\n- 分镜：SHOT-EP001-01\n- 时长：3\n"
                    "### 可复制提示词\n> a man walks\n\n"
                    "## MUSIC-EP001-01 · 片头主题\n- 区间：SHOT-EP001-01\n- 剧情作用：主题曲\n"
                    "### 可复制提示词\n> cinematic orchestral, 90 bpm, instrumental\n\n"
                    "## MUSIC-EP001-02 · 转场过渡\n- 区间：SHOT-EP001-02\n- 剧情作用：过渡音乐\n"
                    "### 可复制提示词\n> soft piano transition, no vocals\n",
                )
                h = Handler.__new__(Handler)
                pack = h._pack(proj, ep)
                self.assertEqual(pack["counts"]["videos"], 1)
                self.assertEqual(pack["counts"]["music"], 2)
                self.assertEqual([v["id"] for v in pack["videos"]], ["MOTION-EP001-01"])
                self.assertEqual(len(pack["music"]), 2)
                for m in pack["music"]:
                    self.assertNotIn("orphan", m)
                    self.assertNotIn("first_frame", m)

    def test_preflight_series_counts_later_episodes(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), HEADER):
                proj = make_project(Path(tmp))
                proj.meta["episodes"]["EP002"] = {}
                proj.save()
                proj.ep_dir("EP002").mkdir(parents=True, exist_ok=True)

                def fake_plan(p, ep, include_optional=False):
                    return [] if ep == "EP001" else ["develop", "write"]

                with patch("cdzl_drama.pipeline.plan", side_effect=fake_plan), \
                     patch.object(type(config), "llm_configured", new_callable=PropertyMock, return_value=True), \
                     patch.object(config, "max_tokens_for", return_value=65536):
                    r = preflight.check(
                        proj, "EP001", {"all_episodes": True, "mode": "auto"},
                        probe_fn=lambda: {"ok": True, "models": [config.llm_model]},
                    )
                self.assertEqual(r["steps"], 2)
                self.assertTrue(r["ok"])
                self.assertEqual(len(r["planned_names"]), 2)
                self.assertIn(BY_ID["develop"].name, r["planned_names"])
                self.assertIn(BY_ID["write"].name, r["planned_names"])

    def test_image_base_url_can_be_cleared(self):
        orig = config.image_base_url
        with tempfile.TemporaryDirectory() as tmp:
            with patch.object(config, "runtime_file", Path(tmp) / "runtime.json"):
                try:
                    config.set_stage_settings(image_base_url="http://img.local/v1")
                    self.assertEqual(config.image_base_url, "http://img.local/v1")
                    config.set_stage_settings(image_base_url="")
                    self.assertEqual(config.image_base_url, "")
                    self.assertEqual(config.describe()["image_base_url_override"], "")
                    self.assertEqual(config.describe()["image_base_url"], config.llm_base_url)
                finally:
                    config.image_base_url = orig


if __name__ == "__main__":
    unittest.main()
