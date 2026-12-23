"""门禁卡点两条出路：一键跑不因旧稿暂停 + 让 AI 按问题单修复再重跑门禁。

- auto（一键跑本集）遇到「已有内容但未过门禁」的旧稿不再停在 awaiting 等确认，
  直接重跑覆盖（write_doc 覆盖前自动快照，版本历史可回滚）。
- 门禁真没过时，step_done / 状态落盘都带结构化问题单；gate_fix.fix() 把问题单
  与当前全文交给模型修一版，写回后重跑真实门禁，如实返回是否通过。
"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import gate_fix, llm, pipeline
from cdzl_drama.project import Project
from cdzl_drama.stages import Stage
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"

STAGE = Stage(
    id="assets",
    name="视觉设定",
    skill="short-drama-assets",
    doc="视觉设定.md",
    deps=[],
    min_chars=1,
)


class FakeSkill:
    def body(self) -> str:
        return "技能规范：条目写成 `## <类型> · <名称>`，连戏锁写成 `- 连戏锁：LOCK-xxx`。"

    def digest(self) -> str:
        return "fake12345678"


def make_project(root: Path, old_text: str = "") -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "演示项目"}, ensure_ascii=False), encoding="utf-8"
        )
        proj = Project.load("demo")
        if old_text:
            doc = folder / "剧集" / "EP001" / STAGE.doc
            doc.parent.mkdir(parents=True)
            doc.write_text(old_text, encoding="utf-8")
        return proj


def pass_gate(self, stage, episode):
    ep = self.meta.setdefault("episodes", {}).setdefault(episode, {})
    ep.setdefault(stage.id, {})["status"] = "passed"
    self.save()
    return {"ok": True, "reasons": [], "issues": [], "warnings": [], "blocked_by": [], "missing": []}


def fail_gate(issues):
    def _fail(self, stage, episode):
        ep = self.meta.setdefault("episodes", {}).setdefault(episode, {})
        ep.setdefault(stage.id, {})["status"] = "draft"
        self.save()
        return {
            "ok": False,
            "reasons": [f"{i['doc']}：{i['message']}" for i in issues],
            "issues": list(issues),
            "warnings": [],
            "blocked_by": [],
            "missing": [],
        }

    return _fail


class AutoRunOverwriteTest(unittest.TestCase):
    def test_auto_overwrites_unpassed_draft_and_finishes(self):
        """旧稿（未过门禁）存在时，一键跑本集不能停在 awaiting，要覆盖并一路跑完。"""
        old_text = "这是旧的手写稿，格式不符合门禁要求。"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, old_text)
                events = []
                with (
                    patch.object(pipeline, "STAGES", [STAGE]),
                    patch.object(pipeline, "BY_ID", {STAGE.id: STAGE}),
                    patch.object(pipeline, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(pipeline, "build_prompt", lambda *a, **k: ([], {})),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: None),
                    patch.object(Project, "gate", pass_gate),
                    patch.object(llm, "stream", lambda messages, stage=None, tag="": iter(["新版本正文内容"])),
                ):
                    events = list(pipeline.run(proj, "EP001", mode="auto"))
                # 不再出现 awaits-overwrite 的暂停
                done = [p for e, p in events if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "done", done)
                self.assertFalse(any(e == "pipeline_done" and p.get("status") == "awaiting" for e, p in events))
                self.assertEqual(proj.read_doc(STAGE, "EP001"), "新版本正文内容")
                # 旧稿被自动快照，可在版本历史回滚
                versions = proj.list_versions(STAGE, "EP001")
                self.assertTrue(versions, "覆盖前必须快照旧稿")
                self.assertEqual(proj.read_version(STAGE, "EP001", versions[0]["id"]), old_text)


class GateFixTest(unittest.TestCase):
    def test_fix_prompt_carries_issues_and_current_doc(self):
        issue = {
            "id": "GN-003", "level": "blocker", "stage": "assets",
            "doc": STAGE.doc, "ref": "LOCK-EP001-1",
            "message": "连戏锁语法不完整", "fix": "写成 `- 连戏锁：LOCK-EP001-1 角色=…`",
        }
        messages = gate_fix.build_fix_messages(
            STAGE, FakeSkill(), None, "EP001", "旧稿全文ABC", [issue], "尽量少删内容",
        )
        joined = messages[0]["content"] + messages[1]["content"]
        self.assertIn("技能规范", joined)
        self.assertIn("旧稿全文ABC", joined)
        self.assertIn("GN-003", joined)
        self.assertIn("LOCK-EP001-1", joined)
        self.assertIn("连戏锁语法不完整", joined)
        self.assertIn("尽量少删内容", joined)

    def test_fix_writes_revision_reruns_gate_and_calls_after_pass(self):
        issue = {
            "id": "GN-003", "level": "blocker", "stage": "assets", "doc": STAGE.doc,
            "ref": "LOCK-EP001-1", "message": "连戏锁语法不完整", "fix": "补全语法",
        }
        calls = {"gate": 0, "after": 0}
        fixed_text = "修复后的完整视觉设定全文"

        def gate(self, stage, episode):
            calls["gate"] += 1
            if calls["gate"] == 1:
                return fail_gate([issue])(self, stage, episode)
            return pass_gate(self, stage, episode)

        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "旧稿")
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda messages, stage=None, tag="": fixed_text),
                    patch.object(Project, "gate", gate),
                    patch.object(
                        pipeline, "after_stage_pass",
                        lambda *a, **k: calls.__setitem__("after", calls["after"] + 1),
                    ),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertTrue(r["ok"], r)
                self.assertTrue(r["fixed"])
                self.assertEqual(proj.read_doc(STAGE, "EP001"), fixed_text)
                self.assertEqual(calls["gate"], 2, "写回后必须重跑真实门禁")
                self.assertEqual(calls["after"], 1, "修复通过后要走与流水线相同的通过后钩子")

    def test_fix_reports_failure_honestly_when_still_blocked(self):
        issue = {
            "id": "GN-003", "level": "blocker", "stage": "assets", "doc": STAGE.doc,
            "ref": "", "message": "还是缺条目", "fix": "补条目",
        }
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "旧稿")
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda messages, stage=None, tag="": "没修好的稿"),
                    patch.object(Project, "gate", fail_gate([issue])),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: self.fail("没过门禁不能走通过钩子")),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertFalse(r["ok"], "修复后仍未过门禁必须如实返回失败")
                self.assertFalse(r["fixed"])
                self.assertTrue(r["reasons"], "必须把剩余原因带回去给用户")
                self.assertEqual(r["issues"][0]["id"], "GN-003")

    def test_already_passing_gate_does_not_call_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "已合规稿")
                with (
                    patch.object(Project, "gate", pass_gate),
                    patch.object(llm, "complete", lambda *a, **k: self.fail("已通过不应再调模型")),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertTrue(r["ok"])
                self.assertTrue(r["already"])
                self.assertEqual(proj.read_doc(STAGE, "EP001"), "已合规稿")


if __name__ == "__main__":
    unittest.main()
