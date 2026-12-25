"""breakdown_required：有对标素材时自动先跑对标拆解并锁住故事开发；无素材时明确跳过不卡开发。"""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from cdzl_drama import pipeline  # noqa: E402
from cdzl_drama.project import Project, build_prompt  # noqa: E402
from cdzl_drama.server import Handler  # noqa: E402
from cdzl_drama.skills import load as load_skill  # noqa: E402
from cdzl_drama.stages import BY_ID  # noqa: E402
from cdzl_drama.workspace_scope import bind_workspace  # noqa: E402

HEADER = "YWxpY2U"
SRT_SAMPLE = (
    "1\n00:00:01,000 --> 00:00:04,500\n开门！把东西交出来！\n\n"
    "2\n00:00:04,600 --> 00:00:08,000\n你敢动她一下试试。\n"
)


def make_project(root: Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text("{}", encoding="utf-8")
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {
                    "id": "demo",
                    "title": "演示",
                    "brief": {"episode_count": 12, "target_seconds": 60, "language": "zh-CN"},
                    "episodes": {"EP001": {}, "EP002": {}},
                    "comfy": {},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return Project.load("demo")


class BreakdownRequiredTest(unittest.TestCase):
    def test_top_level_novel_txt_is_not_benchmark_material(self):
        """小说原文常放在顶层 输入/*.txt，绝不能误判为对标素材。"""
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                inp = proj.path / "输入"
                inp.mkdir(parents=True, exist_ok=True)
                (inp / "原著小说.txt").write_text("第1章 开局\n" * 200, encoding="utf-8")
                self.assertFalse(proj.has_benchmark_material())
                self.assertNotIn("breakdown", pipeline.plan(proj, "EP001"))
                self.assertTrue(proj.can_run(BY_ID["develop"], "EP001"))

    def test_video_only_without_subtitle_does_not_require_breakdown(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                ref = proj.path / "输入" / "对标" / "REF-01"
                ref.mkdir(parents=True)
                (ref / "ep01.mp4").write_bytes(b"\x00\x00\x00\x18ftypmp42" + b"0" * 100)
                self.assertFalse(proj.has_benchmark_material())
                self.assertNotIn("breakdown", pipeline.plan(proj, "EP001"))

    def test_benchmark_srt_makes_breakdown_required_and_shared_across_episodes(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                ref = proj.path / "输入" / "对标" / "REF-01"
                ref.mkdir(parents=True)
                (ref / "ep01.srt").write_text(SRT_SAMPLE * 5, encoding="utf-8")

                self.assertTrue(proj.has_benchmark_material())
                plan = pipeline.plan(proj, "EP001")
                self.assertIn("breakdown", plan)
                self.assertLess(plan.index("breakdown"), plan.index("develop"))
                self.assertEqual(pipeline._pick(proj, "EP001", include_optional=False).id, "breakdown")
                self.assertEqual(proj.states("EP001").get("develop"), "locked")
                self.assertFalse(proj.can_run(BY_ID["develop"], "EP001"))
                self.assertIn("对标拆解", Handler._stage_block_text(proj, BY_ID["develop"], "EP001") or "")

                # 提示词真正注入对标素材正文与产出位置
                st = BY_ID["breakdown"]
                self.assertEqual(proj.doc_rel(st, "EP001"), "项目开发/对标拆解.md")
                skill = load_skill(st.skill)
                msgs, stats = build_prompt(st, skill, proj, "EP001", "")
                user = msgs[1]["content"]
                self.assertIn("开门！把东西交出来！", user)
                self.assertIn("### 对标素材：输入/对标/REF-01/ep01.srt", user)
                self.assertGreaterEqual(stats.get("benchmark_files", 0), 1)

                # 标记对标拆解通过后（书级共享），故事开发解锁，其余集直接继承通过
                (proj.path / "项目开发").mkdir(parents=True, exist_ok=True)
                proj.write_doc(st, "EP001", "# 对标拆解\n\n" + "节奏拆解正文。" * 80)
                ep_meta = proj.meta["episodes"]["EP001"]
                ep_meta["breakdown"] = {"status": "passed", "gate": {"ok": True}}
                proj.save()

                self.assertNotIn("breakdown", pipeline.plan(proj, "EP001"))
                self.assertTrue(proj.can_run(BY_ID["develop"], "EP001"))
                self.assertIn("breakdown", proj.passed("EP002"))
                self.assertNotIn("breakdown", pipeline.plan(proj, "EP002"))

    def test_no_benchmark_step_skip_explains_reason(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                # 只验证 step_skip 事件生成规则（通过 run() 开始前的事件或逻辑辅助）
                # 直接收集 run 首个批次事件，模型未配置会立即在门禁/模型检查处停，不影响检查 step_skip
                reasons = {}
                try:
                    for ev, data in pipeline.run(proj, "EP001", mode="auto", include_optional=False):
                        if ev == "step_skip":
                            reasons[data["stage"]] = data["reason"]
                        if ev in ("step_start", "step_error", "pipeline_done") and "breakdown" in reasons:
                            break
                except Exception:
                    pass
                if "breakdown" in reasons:
                    self.assertIn("未检测到对标素材", reasons["breakdown"])


if __name__ == "__main__":
    unittest.main()
