"""P0：有原著拆解时「原著分析」不再默认跳过 + 按计划集数/时长估算建议拆解章数。"""

import json
import tempfile
import unittest
from pathlib import Path

from cdzl_drama import pipeline, scan
from cdzl_drama.project import Project
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


def make_project(root: Path, brief=None, chapters: int = 0, extracts: int = 0,
                 extract_text: str = "") -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text("{}", encoding="utf-8")
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {
                    "id": "demo",
                    "title": "演示",
                    "brief": brief or {"episode_count": 12, "target_seconds": 60},
                    "episodes": {"EP001": {}},
                    "comfy": {},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        if chapters:
            sa = folder / "项目开发" / "source-analysis"
            ch = sa / "chapters"
            ch.mkdir(parents=True)
            idx = {
                "source": {"artifact": "演示原著.txt", "char_count": chapters * 200},
                "chapter_unit": "章",
                "chapters": [
                    {
                        "sequence": i,
                        "source_number": i,
                        "title": f"第{i}章",
                        "char_count": 200,
                    }
                    for i in range(1, chapters + 1)
                ],
                "problems": [],
            }
            (sa / "_index.json").write_text(
                json.dumps(idx, ensure_ascii=False), encoding="utf-8"
            )
            for i in range(1, extracts + 1):
                text = extract_text or (
                    f"# ch-{i} 第{i}章\n\n## 情节点\n"
                    f"P1 行动 | 事件一 | 涉及：甲 | 功能：变局\nP2 对话 | 事件二 | 涉及：乙 | 功能：变局\nP3 信息 | 事件三 | 涉及：丙 | 功能：变局\n"
                )
                (ch / f"ch-{i}-extract.md").write_text(text, encoding="utf-8")
        return Project.load("demo")


class AnalyzeRequiredTest(unittest.TestCase):
    def test_no_source_keeps_analyze_optional(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                self.assertFalse(proj.source_extract_started())
                self.assertNotIn("analyze", pipeline.plan(proj, "EP001"))
                # 没导入原著时原著分析不可跑，include_optional=True 也不该排进计划（纯原创可勾选其它可选阶段）
                self.assertNotIn("analyze", pipeline.plan(proj, "EP001", include_optional=True))
                self.assertIn("breakdown", pipeline.plan(proj, "EP001", include_optional=True))
                self.assertFalse(proj.can_run(BY_ID["analyze"], "EP001"))
                self.assertIsNotNone(proj.block_reason(BY_ID["analyze"], "EP001"))
                self.assertNotEqual(proj.states("EP001").get("develop"), "locked")
                self.assertTrue(proj.can_run(BY_ID["develop"], "EP001"))

    def test_source_without_extract_is_not_required(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=5, extracts=0)
                self.assertFalse(proj.source_extract_started())
                self.assertNotIn("analyze", pipeline.plan(proj, "EP001"))
                # 零拆解时原著分析仍被 block_reason 拦住
                self.assertFalse(proj.can_run(BY_ID["analyze"], "EP001"))

    def test_source_with_extract_makes_analyze_required_and_locks_develop(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=5, extracts=2)
                self.assertTrue(proj.source_extract_started())
                self.assertIn("analyze", pipeline.plan(proj, "EP001"))
                picked = pipeline._pick(proj, "EP001", include_optional=False)
                self.assertEqual(picked.id if picked else None, "analyze")
                self.assertEqual(proj.states("EP001").get("develop"), "locked")
                self.assertFalse(proj.can_run(BY_ID["develop"], "EP001"))
                # 通过原著分析后：发展解锁，不再出现在计划里
                ep = proj.meta["episodes"]["EP001"]
                ep["analyze"] = {"status": "passed"}
                proj.save()
                self.assertNotIn("analyze", pipeline.plan(proj, "EP001"))
                self.assertNotEqual(proj.states("EP001").get("develop"), "locked")
                self.assertTrue(proj.can_run(BY_ID["develop"], "EP001"))
                nxt = pipeline._pick(proj, "EP001", include_optional=False)
                self.assertEqual(nxt.id if nxt else None, "develop")

    def test_breakdown_stays_optional_even_with_source(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, chapters=3, extracts=1)
                self.assertNotIn("breakdown", pipeline.plan(proj, "EP001"))


class SourceEstimateTest(unittest.TestCase):
    def test_estimate_scales_with_episodes_and_duration(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, {"episode_count": 12, "target_seconds": 60})
                est = scan.estimate_source_range(proj.path, proj.meta["brief"])
                self.assertIsNotNone(est)
                self.assertEqual(est["low"], 13)
                self.assertEqual(est["high"], 26)
                self.assertFalse(est["calibrated"])
                self.assertFalse(est["reached"])
                longer = scan.estimate_source_range(
                    proj.path, {"episode_count": 12, "target_seconds": 100}
                )
                self.assertGreater(longer["high"], est["high"])
                many = scan.estimate_source_range(
                    proj.path, {"episode_count": 24, "target_seconds": 60}
                )
                self.assertGreater(many["low"], est["low"])

    def test_estimate_calibrates_density_and_caps_total(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                dense_text = (
                    "# ch-1 第1章\n\n## 情节点\n"
                    + "\n".join(f"P{i} 行动 | 事件{i} | 涉及：甲 | 功能：变局" for i in range(1, 7))
                    + "\n"
                )
                proj = make_project(
                    root, {"episode_count": 12, "target_seconds": 60},
                    chapters=200, extracts=3, extract_text=dense_text,
                )
                est = scan.estimate_source_range(proj.path, proj.meta["brief"])
                self.assertTrue(est["calibrated"])
                self.assertEqual(est["avg_points"], 6.0)
                self.assertEqual(est["done"], 3)
                self.assertEqual(est["chapter_count"], 200)
                # 每章情节点更密 → 一集消化章数更少
                self.assertLess(est["high"], 26)

    def test_estimate_caps_to_chapter_count_and_marks_reached(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(
                    root, {"episode_count": 12, "target_seconds": 60},
                    chapters=20, extracts=20,
                )
                est = scan.estimate_source_range(proj.path, proj.meta["brief"])
                self.assertEqual(est["high"], 20)
                self.assertLessEqual(est["low"], est["high"])
                self.assertTrue(est["reached"])

    def test_invalid_brief_returns_none(self):
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)
                self.assertIsNone(scan.estimate_source_range(proj.path, {}))
                self.assertIsNone(scan.estimate_source_range(proj.path, None))
                self.assertIsNone(scan.estimate_source_range(
                    proj.path, {"episode_count": 0, "target_seconds": 60}
                ))


if __name__ == "__main__":
    unittest.main()
