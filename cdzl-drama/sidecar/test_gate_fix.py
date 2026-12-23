"""门禁卡点两条出路：一键跑不因旧稿暂停 + 让 AI 按问题单修复再重跑门禁。

- auto（一键跑本集）遇到「已有内容但未过门禁」的旧稿不再停在 awaiting 等确认，
  直接重跑覆盖（write_doc 覆盖前自动快照，版本历史可回滚）。
- 门禁真没过时，step_done / 状态落盘都带结构化问题单；gate_fix.fix() 把问题单
  与当前全文交给模型修一版，写回后重跑真实门禁，如实返回是否通过。
"""

import json
import re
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


class CopyableIntruderTest(unittest.TestCase):
    """可复制提示词小节内混入 `---` 等非 `>` 行：官方 checker 判不过，AI 修复要真正解决。"""

    DOC_WITH_SEP = (
        "# EP001 图片提示词\n\n---\n\n## IMG-SUYAN-SHEET · 苏砚角色板\n\n"
        "- 参考：无（纯文生图）\n\n### 可复制提示词\n> a long prompt\n\n---\n\n"
        "## IMG-SHEET-B · 第二张\n\n### 可复制提示词\n> another prompt\n"
    )

    def test_strip_copyable_intruders_removes_separator_inside_block_only(self):
        cleaned, removed = gate_fix.strip_copyable_intruders(self.DOC_WITH_SEP)
        self.assertEqual(removed, 1)
        self.assertIn("# EP001 图片提示词\n\n---\n", cleaned, "小节外的分隔线不能动")
        self.assertIn("> a long prompt", cleaned)
        self.assertIn("> another prompt\n", cleaned)
        self.assertNotIn("> a long prompt\n\n---", cleaned)
        again, removed2 = gate_fix.strip_copyable_intruders(cleaned)
        self.assertEqual(removed2, 0)
        self.assertEqual(again, cleaned)

    def test_fix_cleans_pure_format_noise_without_model(self):
        def gate(self, stage, episode):
            if "> a long prompt\n\n---" in self.read_doc(stage, episode):
                return fail_gate([{
                    "id": "OFF-f43a2d", "level": "blocker", "stage": "assets",
                    "doc": STAGE.doc, "ref": "", "fix": "",
                    "message": "缺少唯一且非空的可复制提示词：小节内有不以 `>` 开头的行——删掉：---",
                }])(self, stage, episode)
            return pass_gate(self, stage, episode)

        after = []
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, self.DOC_WITH_SEP)
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda *a, **k: self.fail("纯格式问题不应再调模型")),
                    patch.object(Project, "gate", gate),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: after.append(1)),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertTrue(r["ok"], r)
                self.assertTrue(r["fixed"])
                self.assertEqual(r["cleaned"], 1)
                self.assertEqual(after, [1], "清理后门禁通过也要走通过钩子")
                self.assertNotIn("> a long prompt\n\n---", proj.read_doc(STAGE, "EP001"))

    def test_fix_strips_intruders_from_model_output(self):
        def gate(self, stage, episode):
            text = self.read_doc(stage, episode)
            if "the real prompt" not in text or "---" in text:
                return fail_gate([{
                    "id": "GN-003", "level": "blocker", "stage": "assets",
                    "doc": STAGE.doc, "ref": "", "message": "仍有分隔线", "fix": "删掉 ---",
                }])(self, stage, episode)
            return pass_gate(self, stage, episode)

        fixed = "## IMG-A · 角色板\n\n### 可复制提示词\n> the real prompt\n\n---\n\n## 结尾\n"
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "初稿（待修）")
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda *a, **k: fixed),
                    patch.object(Project, "gate", gate),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: None),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertTrue(r["ok"], r)
                self.assertEqual(r["cleaned"], 1)
                self.assertIn("> the real prompt", proj.read_doc(STAGE, "EP001"))
                self.assertNotIn("---", proj.read_doc(STAGE, "EP001"))

    def test_auto_run_cleans_generated_copyable_separator_before_gate(self):
        generated = (
            "# EP001 图片提示词\n\n## IMG-A · 角色板\n\n"
            "### 可复制提示词\n> prompt\n\n---\n"
        )
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root)

                def gate(self, stage, episode):
                    if "---" in self.read_doc(stage, episode):
                        return fail_gate([{
                            "id": "OFF-f43a2d", "level": "blocker", "stage": "assets",
                            "doc": STAGE.doc, "ref": "", "fix": "", "message": "分隔线在小节内",
                        }])(self, stage, episode)
                    return pass_gate(self, stage, episode)

                with (
                    patch.object(pipeline, "STAGES", [STAGE]),
                    patch.object(pipeline, "BY_ID", {STAGE.id: STAGE}),
                    patch.object(pipeline, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(pipeline, "build_prompt", lambda *a, **k: ([], {})),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: None),
                    patch.object(Project, "gate", gate),
                    patch.object(llm, "stream", lambda messages, stage=None, tag="": iter([generated])),
                ):
                    events = list(pipeline.run(proj, "EP001", mode="auto"))
                done = [p for e, p in events if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "done", done)
                self.assertNotIn("---", proj.read_doc(STAGE, "EP001"))


class RepairRoundsTest(unittest.TestCase):
    """修复要把整篇文档重新输出：输出被截断不落盘；第一轮不过自动再修一轮。"""

    ISSUE = {
        "id": "DU-002", "level": "blocker", "stage": "assets", "doc": STAGE.doc,
        "ref": "", "message": "合计 50s 与目标 100s 相差 50%", "fix": "调整时长合计到 90–110s",
    }

    def tearDown(self):
        llm._set_finish_reason("")

    def test_truncated_output_is_not_written_and_original_kept(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "原始文档全文")
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda *a, **k: "半截修复稿……"),
                    patch.object(llm, "finish_reason", lambda: "length"),
                    patch.object(Project, "gate", fail_gate([self.ISSUE])),
                    patch.object(pipeline, "after_stage_pass",
                                 lambda *a, **k: self.fail("截断稿不能走通过钩子")),
                ):
                    with self.assertRaises(llm.LLMError) as ctx:
                        gate_fix.fix(proj, STAGE, "EP001")
                self.assertIn("截断", str(ctx.exception))
                self.assertEqual(proj.read_doc(STAGE, "EP001"), "原始文档全文",
                                 "被截断的输出绝不能覆盖原稿")

    def test_second_round_uses_updated_gate_and_can_pass(self):
        replies = ["第一轮修复稿", "第二轮修复稿"]
        gate_calls = []
        issue = self.ISSUE

        def gate(self, stage, episode):
            text = self.read_doc(stage, episode)
            gate_calls.append(text)
            if "第二轮修复稿" in text:
                return pass_gate(self, stage, episode)
            return fail_gate([issue])(self, stage, episode)

        after = []
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER):
                proj = make_project(root, "原始文档")
                with (
                    patch.object(gate_fix, "load_skill_for", lambda st: FakeSkill()),
                    patch.object(llm, "complete", lambda *a, **k: replies.pop(0)),
                    patch.object(Project, "gate", gate),
                    patch.object(pipeline, "after_stage_pass", lambda *a, **k: after.append(1)),
                ):
                    r = gate_fix.fix(proj, STAGE, "EP001")
                self.assertTrue(r["ok"], r)
                self.assertTrue(r["fixed"])
                self.assertEqual(len(replies), 0, "第一轮没过应自动再修一轮")
                self.assertEqual(proj.read_doc(STAGE, "EP001"), "第二轮修复稿")
                self.assertEqual(after, [1])

    def test_fix_messages_carry_target_seconds_and_no_truncation_rule(self):
        messages = gate_fix.build_fix_messages(
            STAGE, FakeSkill(), None, "EP001", "旧稿", [self.ISSUE],
        )
        system = messages[0]["content"]
        self.assertIn("截断", system)
        self.assertIn("增删镜头", system)


class DurationAutofixTest(unittest.TestCase):
    def test_fix_durations_maps_tiers_and_hits_target_range(self):
        from cdzl_drama.project import DURATION_TIERS, fix_durations
        text = "# EP001 分镜\n\n" + "\n".join(
            f"## SHOT-EP001-{i:03d}\n- 时长：{d}s"
            for i, d in enumerate([6, 6, 6, 6, 9, 9, 9, 6, 9, 12, 12], 1)
        )
        fixed, changed = fix_durations(text, 100.0)
        self.assertTrue(changed)
        vals = [int(v) for v in re.findall(r"- 时长：(\d+)s", fixed)]
        self.assertEqual(len(vals), 11)
        self.assertTrue(all(v in DURATION_TIERS for v in vals), vals)
        self.assertGreaterEqual(sum(vals), 90)
        self.assertLessEqual(sum(vals), 110)
        self.assertEqual(fix_durations(fixed, 100.0), (fixed, False), "已合规不应再改")

    def test_fix_durations_without_target_only_snaps_tiers(self):
        from cdzl_drama.project import fix_durations
        fixed, changed = fix_durations("- 时长：6s\n- 时长：9s\n- 时长：5s", None)
        self.assertTrue(changed)
        self.assertEqual(re.findall(r"- 时长：(\d+)s", fixed), ["5", "8", "5"])

    def test_fix_durations_short_storyboard_8_shots_reaches_target(self):
        from cdzl_drama.project import DURATION_TIERS, fix_durations
        text = "\n".join(
            f"## SHOT-EP001-{i:03d}\n- 时长：{d}s"
            for i, d in enumerate([5, 5, 6, 6, 6, 8, 8, 6], 1)
        )
        fixed, changed = fix_durations(text, 100.0)
        self.assertTrue(changed)
        vals = [int(v) for v in re.findall(r"- 时长：(\d+)s", fixed)]
        self.assertTrue(all(v in DURATION_TIERS for v in vals), vals)
        self.assertTrue(90 <= sum(vals) <= 110, vals)


class VideoStageAutofixTest(unittest.TestCase):
    def test_resolve_pending_refs_only_touches_plain_pending(self):
        from cdzl_drama.project import resolve_pending_refs_to_text2video
        text = (
            "## SHOT-EP001-001 · a\n- 输入参考图：无（待补参考图：苏砚工装中近景）\n"
            "## SHOT-EP001-002 · b\n- 输入参考图：REF-r1（顺序：1）· 图/a.png《a》"
            "（用途：外貌；控制：全；不得控制：无）；待补参考图：背面\n"
        )
        out, n = resolve_pending_refs_to_text2video(text)
        self.assertEqual(n, 1)
        self.assertIn("- 输入参考图：无（文生视频）", out)
        self.assertIn("REF-r1", out, "已有真实槽位的行不能动")

    def test_align_video_durations_syncs_motion_to_shot(self):
        from cdzl_drama.project import align_video_durations
        sb = "## SHOT-EP001-001 · a\n- 时长：15s\n\n## SHOT-EP001-002 · b\n- 时长：8s\n"
        video = (
            "## MOTION-EP001-001 · a\n- 分镜：SHOT-EP001-001\n- 时长：10s\n\n"
            "## MOTION-EP001-002 · b\n- 分镜：SHOT-EP001-002\n- 时长：10s\n"
        )
        out, changed = align_video_durations(video, sb)
        self.assertTrue(changed)
        self.assertEqual(re.findall(r"- 时长：(\d+s)", out), ["15s", "8s"])

    def test_placeholder_pattern_ignores_ordinary_zhanwei_prose(self):
        from cdzl_drama import lint
        self.assertIsNone(lint.PLACEHOLDER.search("静默已在标秒时段内占位。"))
        self.assertIsNotNone(lint.PLACEHOLDER.search("此处待补充"))
        self.assertIsNotNone(lint.PLACEHOLDER.search("【占位】"))


class HardStageRulesTest(unittest.TestCase):
    def test_storyboard_rules_pin_duration_tiers_and_scene_coverage(self):
        from cdzl_drama.project import hard_stage_rules
        joined = "\n".join(hard_stage_rules("storyboard", 100.0))
        self.assertIn("90–110s", joined)
        self.assertIn("5/8/10/15/20/30", joined)
        self.assertIn("未拍场次", joined)

    def test_video_prompts_rules_pin_totals(self):
        from cdzl_drama.project import hard_stage_rules
        joined = "\n".join(hard_stage_rules("video-prompts", 100.0))
        self.assertIn("90–110s", joined)
        self.assertIn("MOTION", joined)


class FakeLLMResp:
    def __init__(self, payload: bytes):
        self.buf = payload

    def read1(self, n: int) -> bytes:
        out, self.buf = self.buf[:n], self.buf[n:]
        return out

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class LlmFinishReasonTest(unittest.TestCase):
    def tearDown(self):
        llm._set_finish_reason("")

    def test_openai_length_finish_reason_is_exposed(self):
        payload = (
            b'data: {"choices":[{"delta":{"content":"abc"}}]}\n\n'
            b'data: {"choices":[{"delta":{},"finish_reason":"length"}]}\n\n'
            b'data: [DONE]\n\n'
        )
        llm._set_finish_reason("")
        self.assertEqual("".join(llm._iter_sse(FakeLLMResp(payload))), "abc")
        self.assertEqual(llm.finish_reason(), "length")

    def test_anthropic_max_tokens_maps_to_length(self):
        payload = (
            b'data: {"type":"content_block_delta","delta":{"text":"hi"}}\n\n'
            b'data: {"type":"message_delta","delta":{"stop_reason":"max_tokens"}}\n\n'
        )
        llm._set_finish_reason("")
        self.assertEqual("".join(llm._iter_sse(FakeLLMResp(payload))), "hi")
        self.assertEqual(llm.finish_reason(), "length")


if __name__ == "__main__":
    unittest.main()
