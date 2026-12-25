"""项目级目标视频模型（target_video_model）同步 short-drama.json 与提示词模型卡注入测试。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import lint, skills
from cdzl_drama.project import DramaToolError, Project, build_prompt
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"
MANIFEST = {"format": {"prompt_language": "zh-CN", "aspect_ratio": "9:16"}}


class FakeSkill:
    def body(self) -> str:
        return "技能正文"

    def digest(self) -> str:
        return "abc123abc123"

    def pick_references_with_report(self, budget=12000, prefer=()):
        return [], []


def make_proj(projects_root: Path) -> Project:
    folder = projects_root / "demo"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "short-drama.json").write_text(json.dumps(MANIFEST, ensure_ascii=False), encoding="utf-8")
    (folder / ".cdzl-drama.json").write_text(
        json.dumps({"id": "demo", "title": "演示", "brief": {}, "episodes": {}, "comfy": {}}, ensure_ascii=False),
        encoding="utf-8",
    )
    return Project.load("demo")


def _fake_checks_ok():
    return (
        patch.object(Project, "official_gate", side_effect=DramaToolError("test skip official")),
        patch.object(lint, "lint", side_effect=lambda *a, **k: lint.LintResult()),
        patch.object(Project, "_structural_checks", return_value=[]),
        patch("cdzl_drama.memory.check_consistency", return_value={"items": []}),
        patch("cdzl_drama.episode_map.gate_issues", return_value=[]),
    )


class VideoTargetModelTest(unittest.TestCase):
    def test_default_generic_leaves_prompt_language_untouched(self):
        with tempfile.TemporaryDirectory() as d, bind_workspace(Path(d), HEADER) as ws:
            proj = make_proj(ws.projects)
            self.assertEqual(proj.target_video_model(), "generic")
            self.assertEqual(proj.prompt_language("video"), "zh-CN")
            msgs, stats = build_prompt(BY_ID["video-prompts"], FakeSkill(), proj, "EP001", "")
            self.assertEqual(stats["target_video_model"], "generic")
            self.assertNotIn("本剧指定目标视频模型", msgs[0]["content"])

    def test_switch_to_minimax_h3_syncs_manifest_injects_card_and_back(self):
        with tempfile.TemporaryDirectory() as d, bind_workspace(Path(d), HEADER) as ws:
            root = ws.projects
            proj = make_proj(ws.projects)
            applied = proj.update_meta({"brief": {"target_video_model": "minimax-h3"}})
            self.assertEqual(applied.get("manifest_video_model"), "minimax-h3")
            # meta 里不应混入 manifest_* 同步标记
            self.assertNotIn("manifest_video_model", proj.meta)

            reloaded = Project.load("demo")
            self.assertEqual(reloaded.target_video_model(), "minimax-h3")
            m = json.loads((ws.projects / "demo" / "short-drama.json").read_text(encoding="utf-8"))
            prof = m["creator_authority"]["production_profile"]
            self.assertEqual(prof["status"], "accepted")
            self.assertEqual(prof["choices"]["target_video_model"], "minimax-h3")
            self.assertEqual(prof["choices"]["video_prompt_language"], "zh-CN")
            self.assertEqual(prof["choices"]["native_duration_seconds"], {"min": 4, "max": 15})
            self.assertEqual(reloaded.prompt_language("video"), "zh-CN")
            self.assertEqual(reloaded.prompt_language("image"), "zh-CN")

            sk = skills.load("short-drama-video-prompts")
            msgs, stats = build_prompt(BY_ID["video-prompts"], sk, reloaded, "EP001", "")
            sys_text = msgs[0]["content"]
            self.assertIn("本剧指定目标视频模型：minimax-h3", sys_text)
            self.assertIn("retention_analysis", sys_text)
            self.assertIn("non_diegetic_music", sys_text)
            self.assertEqual(stats["model_card"], "minimax-h3.md")
            self.assertIn("<d>[Chinese]", msgs[-1]["content"])
            self.assertIn("lips remain closed", msgs[-1]["content"])
            self.assertIn("简体中文", msgs[-1]["content"])
            self.assertIn("语言硬约束", msgs[-1]["content"])

            # 切回 generic：清理 H3 残留字段，恢复中文提示词
            reloaded.update_meta({"brief": {"target_video_model": "generic"}})
            back = Project.load("demo")
            self.assertEqual(back.target_video_model(), "generic")
            self.assertEqual(back.prompt_language("video"), "zh-CN")
            m2 = json.loads((ws.projects / "demo" / "short-drama.json").read_text(encoding="utf-8"))
            c2 = m2["creator_authority"]["production_profile"]["choices"]
            self.assertEqual(c2["target_video_model"], "generic")
            self.assertNotIn("native_duration_seconds", c2)
            self.assertNotIn("audio_generation", c2)

    def test_invalid_target_model_rejected(self):
        with tempfile.TemporaryDirectory() as d, bind_workspace(Path(d), HEADER) as ws:
            proj = make_proj(ws.projects)
            with self.assertRaises(DramaToolError):
                proj.update_meta({"brief": {"target_video_model": "sora-99"}})

    def test_gate_warns_on_h3_over_15s_shots_without_blocking(self):
        with tempfile.TemporaryDirectory() as d, bind_workspace(Path(d), HEADER) as ws:
            proj = make_proj(ws.projects)
            proj.update_meta({"brief": {"target_video_model": "minimax-h3"}})
            st = BY_ID["storyboard"]
            proj.write_doc(
                st, "EP001",
                "# 分镜\n## SHOT-EP001-001 · 长镜头\n- 时长：20s\n- 内容：人物站立\n"
                "## SHOT-EP001-002 · 短镜头\n- 时长：5s\n- 内容：转身\n",
            )
            patches = _fake_checks_ok()
            for p in patches:
                p.start()
            try:
                g = proj.gate(st, "EP001")
            finally:
                for p in reversed(patches):
                    p.stop()
            self.assertTrue(g["ok"], g)
            warns = g.get("warnings") or []
            self.assertTrue(any("SHOT-EP001-001" in w and "15s" in w for w in warns), warns)
            self.assertFalse(any("SHOT-EP001-002" in w for w in warns), warns)


if __name__ == "__main__":
    unittest.main()
