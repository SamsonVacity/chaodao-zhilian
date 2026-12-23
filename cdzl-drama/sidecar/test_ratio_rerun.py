"""改画幅后的两个保证：

1. `update_meta` 把 brief.aspect_ratio 同步进 short-drama.json 的 format.aspect_ratio
   （官方规则 / 看板读的是清单，不能只改 .cdzl-drama.json）。
2. `pipeline.run(stages=[...])` 能按阶段顺序强制重跑已通过的文档，
   一步不过门禁就停，供改画幅后刷新受影响的阶段。
"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import llm, pipeline
from cdzl_drama.project import Project
from cdzl_drama.stages import Stage
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


class FakeSkill:
    def body(self) -> str:
        return "技能规范。"

    def digest(self) -> str:
        return "fake12345678"


def make_project(root: Path, manifest=None, brief=None) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        if manifest is not None:
            (folder / "short-drama.json").write_text(
                json.dumps(manifest, ensure_ascii=False), encoding="utf-8"
            )
        (folder / ".cdzl-drama.json").write_text(
            json.dumps(
                {
                    "id": "demo",
                    "title": "演示",
                    "brief": brief or {},
                    "episodes": {"EP001": {}},
                    "comfy": {},
                },
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        return Project.load("demo")


def pass_gate(self, stage, episode):
    ep = self.meta.setdefault("episodes", {}).setdefault(episode, {})
    ep.setdefault(stage.id, {})["status"] = "passed"
    self.save()
    return {"ok": True, "reasons": [], "issues": [], "warnings": [], "blocked_by": [], "missing": []}


class ManifestAspectSyncTest(unittest.TestCase):
    def test_aspect_ratio_change_syncs_manifest_format(self):
        manifest = {
            "format": {"aspect_ratio": "9:16", "prompt_language": "zh-CN", "episode_count": 12},
            "title": "演示",
        }
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), manifest, {"aspect_ratio": "9:16"})
            applied = proj.update_meta({"brief": {"aspect_ratio": "16:9"}})
            self.assertEqual(applied.get("manifest_aspect_ratio"), "16:9")
            self.assertNotIn("manifest_aspect_ratio", proj.meta)
            data = json.loads((proj.path / "short-drama.json").read_text(encoding="utf-8"))
            self.assertEqual(data["format"]["aspect_ratio"], "16:9")
            # 清单里其它字段不能被改动
            self.assertEqual(data["format"]["prompt_language"], "zh-CN")
            self.assertEqual(data["format"]["episode_count"], 12)
            # 重新加载后 brief 也是新值，且清单与新 brief 一致
            with bind_workspace(Path(d), HEADER):
                again = Project.load("demo")
            self.assertEqual(again.meta["brief"]["aspect_ratio"], "16:9")
            self.assertIn("画幅：16:9", again.brief_text("EP001"))

    def test_same_ratio_does_not_report_manifest_write(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), {"format": {"aspect_ratio": "9:16"}}, {"aspect_ratio": "9:16"})
            applied = proj.update_meta({"brief": {"aspect_ratio": "9:16"}})
            self.assertNotIn("manifest_aspect_ratio", applied)

    def test_missing_manifest_does_not_break_update(self):
        with tempfile.TemporaryDirectory() as d:
            proj = make_project(Path(d), {"format": {"aspect_ratio": "9:16"}}, {"aspect_ratio": "9:16"})
            (proj.path / "short-drama.json").unlink()
            applied = proj.update_meta({"brief": {"aspect_ratio": "16:9"}})
            self.assertEqual(applied["brief"]["aspect_ratio"], "16:9")
            self.assertNotIn("manifest_aspect_ratio", applied)


class ForceRerunStagesTest(unittest.TestCase):
    def _stages(self):
        return [
            Stage(id="assets", name="视觉设定", skill="s", doc="视觉设定.md", deps=[], min_chars=1),
            Stage(id="director", name="导演定调", skill="s", doc="导演定调.md", deps=["assets"], min_chars=1),
            Stage(id="storyboard", name="分镜与首帧", skill="s", doc="分镜.md", deps=["director"], min_chars=1),
        ]

    def test_reruns_passed_docs_in_stage_order_and_snapshots_old(self):
        stages = self._stages()
        by_id = {s.id: s for s in stages}
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, {"format": {}}, {"aspect_ratio": "16:9"})
                for s in stages:
                    proj.write_doc(s, "EP001", f"old-{s.id}")
                    ep = proj.meta.setdefault("episodes", {}).setdefault("EP001", {})
                    ep[s.id] = {"status": "passed"}
                proj.save()
                calls = []

                def fake_stream(messages, stage=None, tag=""):
                    calls.append(stage.id)
                    yield f"new-{stage.id}"

                with (
                    patch.object(pipeline, "STAGES", stages),
                    patch.object(pipeline, "BY_ID", by_id),
                    patch.object(pipeline, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(pipeline, "build_prompt", lambda *a, **k: ([], {})),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: None),
                    patch.object(Project, "gate", pass_gate),
                    patch.object(llm, "stream", fake_stream),
                ):
                    # 传参顺序故意打乱：应按 STAGES 拓扑序执行
                    events = list(
                        pipeline.run(proj, "EP001", mode="step", stages=["storyboard", "assets", "director"])
                    )
                done = [p for e, p in events if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "done", done)
                self.assertEqual(calls, ["assets", "director", "storyboard"])
                done_stages = [p["stage"] for e, p in events if e == "step_done"]
                self.assertEqual(done_stages, ["assets", "director", "storyboard"])
                # 即使已通过也必须重写，并且旧稿留在版本历史里
                for s in stages:
                    self.assertEqual(proj.read_doc(s, "EP001"), f"new-{s.id}")
                    versions = proj.list_versions(s, "EP001")
                    self.assertTrue(versions, f"{s.id} 覆盖前应快照旧稿")

    def test_unknown_stage_is_rejected_before_running(self):
        stages = self._stages()
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, {"format": {}}, {"aspect_ratio": "16:9"})
                with (
                    patch.object(pipeline, "STAGES", stages),
                    patch.object(pipeline, "BY_ID", {s.id: s for s in stages}),
                ):
                    events = list(pipeline.run(proj, "EP001", mode="step", stages=["assets", "nope"]))
                self.assertEqual(events[0][0], "error")
                self.assertIn("nope", events[0][1]["message"])

    def test_gate_failure_stops_before_next_stage(self):
        stages = self._stages()
        by_id = {s.id: s for s in stages}
        with tempfile.TemporaryDirectory() as d:
            root = Path(d).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, {"format": {}}, {"aspect_ratio": "16:9"})
                for s in stages:
                    proj.write_doc(s, "EP001", f"old-{s.id}")
                    proj.meta.setdefault("episodes", {}).setdefault("EP001", {})[s.id] = {"status": "passed"}
                proj.save()
                calls = []

                def fake_stream(messages, stage=None, tag=""):
                    calls.append(stage.id)
                    yield f"new-{stage.id}"

                def gate(self, stage, episode):
                    if stage.id == "director":
                        return {
                            "ok": False, "reasons": ["导演定调缺项"], "issues": [],
                            "warnings": [], "blocked_by": [], "missing": [],
                        }
                    return pass_gate(self, stage, episode)

                with (
                    patch.object(pipeline, "STAGES", stages),
                    patch.object(pipeline, "BY_ID", by_id),
                    patch.object(pipeline, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(pipeline, "build_prompt", lambda *a, **k: ([], {})),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: None),
                    patch.object(Project, "gate", gate),
                    patch.object(llm, "stream", fake_stream),
                ):
                    events = list(
                        pipeline.run(proj, "EP001", mode="step", stages=["assets", "director", "storyboard"])
                    )
                done = [p for e, p in events if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "blocked", done)
                # 导演定调门禁没过，后面的分镜不能接着跑
                self.assertEqual(calls, ["assets", "director"])
                self.assertEqual(proj.read_doc(stages[2], "EP001"), "old-storyboard")


if __name__ == "__main__":
    unittest.main()
