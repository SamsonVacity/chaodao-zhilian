"""回归：跑视频提示词自动改写分镜「待补参考图」后，分镜不能被误标「需重跑」。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import gate_fix, impact, lint
from cdzl_drama.project import DramaToolError, Project, resolve_pending_refs_to_text2video
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"

SB_ORIG = (
    "# 分镜\n\n"
    "## SHOT-EP001-001 · 雨夜相遇\n"
    "- 时长：8s\n"
    "- 输入参考图：无（待补参考图：首帧出图后回填）\n"
    "### 首帧提示词\n"
    "> 雨夜霓虹下，少女撑伞站在街角，冷色调电影感。\n"
)
SB_TWO_PENDING = SB_ORIG + (
    "\n## SHOT-EP001-002 · 推门而入\n"
    "- 时长：5s\n"
    "- 输入参考图：无（待补参考图：场景图后补）\n"
    "### 首帧提示词\n"
    "> 木门被推开，暖黄灯光洒在少年肩头。\n"
)


def make_proj(root: Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"format": {"prompt_language": "zh-CN"}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {"id": "demo", "title": "演示", "brief": {}, "episodes": {}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return Project.load("demo")


def fake_checks_ok():
    return (
        patch.object(Project, "official_gate", side_effect=DramaToolError("skip official")),
        patch.object(lint, "lint", side_effect=lambda *a, **k: lint.LintResult()),
        patch.object(Project, "_structural_checks", return_value=[]),
        patch("cdzl_drama.memory.check_consistency", return_value={"items": []}),
        patch("cdzl_drama.episode_map.gate_issues", return_value=[]),
    )


class StoryboardStaleBaselineTest(unittest.TestCase):
    def _pass_storyboard(self, proj: Project, text: str = SB_TWO_PENDING):
        st = BY_ID["storyboard"]
        proj.write_doc(st, "EP001", text)
        patches = fake_checks_ok()
        for p in patches:
            p.start()
        try:
            g = proj.gate(st, "EP001")
        finally:
            for p in reversed(patches):
                p.stop()
        self.assertTrue(g["ok"])
        self.assertEqual(proj.meta["episodes"]["EP001"]["storyboard"]["status"], "passed")

    def test_system_rewrite_refreshes_baseline_and_downstream(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_proj(Path(d))
            self._pass_storyboard(proj)
            sb_stage = BY_ID["storyboard"]
            sb2, n = resolve_pending_refs_to_text2video(proj.read_doc(sb_stage, "EP001"))
            self.assertEqual(n, 2)
            proj.write_doc(sb_stage, "EP001", sb2)
            impact.refresh_after_system_edit(proj, sb_stage.id, "EP001")

            ev = impact.evaluate(proj, "EP001")
            self.assertNotIn("storyboard", ev["stale"])
            self.assertFalse(ev["details"]["storyboard"]["own_modified"])

    def test_legacy_bug_snapshot_self_heals_only_pure_system_diff(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_proj(Path(d))
            self._pass_storyboard(proj)
            sb_stage = BY_ID["storyboard"]
            sb2, _ = resolve_pending_refs_to_text2video(SB_TWO_PENDING)
            # 模拟旧 bug：只 write_doc 不刷新基线（例如 write_doc 内部没同步的其它路径）
            with patch.object(impact, "refresh_after_system_edit"):
                proj.write_doc(sb_stage, "EP001", sb2)
            ev = impact.evaluate(proj, "EP001")
            self.assertNotIn("storyboard", ev["stale"], "纯系统替换应被自愈，不误报需重跑")
            self.assertFalse(ev["details"]["storyboard"]["own_modified"])

    def test_human_edit_still_marks_stale(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_proj(Path(d))
            self._pass_storyboard(proj)
            sb_stage = BY_ID["storyboard"]
            sb2, _ = resolve_pending_refs_to_text2video(SB_TWO_PENDING)
            proj.write_doc(sb_stage, "EP001", sb2)
            # 人工接着改了提示词内容（再次走 write_doc 会多存一份快照）
            proj.write_doc(sb_stage, "EP001", sb2.replace("冷色调电影感", "暖色调逆光"))

            ev = impact.evaluate(proj, "EP001")
            self.assertIn("storyboard", ev["stale"])
            self.assertTrue(ev["details"]["storyboard"]["own_modified"])

    def test_gate_fix_video_prompts_already_passed_does_not_dirty_storyboard(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_proj(Path(d))
            self._pass_storyboard(proj)
            vp_stage = BY_ID["video-prompts"]
            vp_text = "# 视频提示词\n## MOTION-EP001-001\n- 时长：8s\n正文\n"
            proj.write_doc(vp_stage, "EP001", vp_text)
            patches = fake_checks_ok()
            for p in patches:
                p.start()
            try:
                vp_gate = proj.gate(vp_stage, "EP001")
                self.assertTrue(vp_gate["ok"])
                # gate_fix 在 already 提前返回前会先跑待补参考图转换
                out = gate_fix.fix(proj, vp_stage, "EP001")
            finally:
                for p in reversed(patches):
                    p.stop()
            self.assertTrue(out.get("already") or out.get("ok"))
            self.assertIn("文生视频", proj.read_doc(BY_ID["storyboard"], "EP001"))
            ev = impact.evaluate(proj, "EP001")
            self.assertNotIn("storyboard", ev["stale"])
            self.assertNotIn("video-prompts", ev["stale"])


if __name__ == "__main__":
    unittest.main()
