"""门禁修复闭环回归测试：

1. PLACEHOLDER 无捕获组却调 m.group(1) 的 IndexError 崩溃；
2. 跨文档「分镜 ↔ 视频提示词」一致性问题归 video-prompts，不拿旧视频稿卡分镜；
3. 「未拍场次：无」确定性删除（AI 修复与流水线后处理共用）；
4. 门禁修复互斥锁（防重复点击并发覆盖同一篇文档）与流水线互斥；
5. AI 修复流式输出（on_delta 实时回调）与失败不写入半截稿；
6. 异常中断时 running 阶段状态复位（mark_idle / pipeline finally）。
"""

import json
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import gate_fix, lint, llm, pipeline
from cdzl_drama.project import Project, strip_empty_unshot
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"


class PlaceholderCrashTest(unittest.TestCase):
    def test_placeholder_lint_does_not_raise_index_error(self):
        for text in ("这里 TODO 一下", "视觉设定待补充", "细节待定", "【占位】"):
            res = lint.lint("review", text, "审查报告.md")
            ids = [i.id for i in res.issues]
            self.assertIn("GN-001", ids, text)
        # 普通「占位」二字不误伤（沿用原测试约定）
        self.assertIsNone(lint.PLACEHOLDER.search("静默已在标秒时段内占位。"))


class CrossDocAttributionTest(unittest.TestCase):
    def test_duration_mismatch_goes_to_video_prompts_not_storyboard(self):
        out = "\n".join([
            "ERROR: SHOT-EP001-001: 分镜时长 5 秒与视频提示词 15 秒不一致；视频提示词时长必须与分镜一致",
            "ERROR: 分镜.md/视频提示词.md: SHOT 与 MOTION 未一一对应",
            "ERROR: MOTION-EP001-002: 分镜有 SHOT-EP001-002 但视频提示词时长不一致",
            "ERROR: 分镜.md: 未拍场次必须写成 <场景 ID>（理由：……），多项用；分隔",
        ])
        from cdzl_drama.project import _stage_of
        res = lint.parse_official(out, _stage_of)
        stages = [i.stage for i in res.issues]
        self.assertEqual(stages[:3], ["video-prompts", "video-prompts", "video-prompts"])
        self.assertEqual(stages[3], "storyboard")


class EmptyUnshotTest(unittest.TestCase):
    def test_strip_empty_unshot_only_removes_none_lines(self):
        src = (
            "# 分镜\n\n- 未拍场次：无（三场全覆盖）\n\n"
            "## SHOT-EP001-001\n- 时长：5s\n"
            "- 未拍场次：EP001-SC003（理由：夜戏改日拍）\n"
            "* 未拍场次：无。\n"
        )
        out, n = strip_empty_unshot(src)
        self.assertEqual(n, 2)
        self.assertNotIn("无（三场全覆盖）", out)
        self.assertNotIn("未拍场次：无。", out)
        self.assertIn("EP001-SC003（理由：夜戏改日拍）", out)

    def test_pipeline_post_process_strips_none_unshot(self):
        sb = "未拍场次：无\n## SHOT-EP001-001\n- 时长：5s\n"
        proj = type("P", (), {"target_seconds": lambda self: 5})()
        out = pipeline._post_process_text(BY_ID["storyboard"], sb, "", proj)
        self.assertNotIn("未拍场次", out)

    def test_fix_prompt_explains_deleting_unshot_line(self):
        sb_stage = BY_ID["storyboard"]
        issue = {"id": "OFF-1", "ref": "", "doc": "分镜.md", "message": "未拍场次必须写成 <场景 ID>（理由：……）"}
        skill = type("SK", (), {"body": lambda self: "技能规范"})()
        msgs = gate_fix.build_fix_messages(sb_stage, skill, None, "EP001", "- 未拍场次：无", [issue])
        joined = msgs[0]["content"] + msgs[1]["content"]
        self.assertIn("整行删掉", joined)


class FixLockTest(unittest.TestCase):
    def tearDown(self):
        gate_fix.end_fix("projA", "EP001")
        gate_fix.end_fix("projA", "EP002")

    def test_second_fix_for_same_episode_rejected_until_end(self):
        with patch.object(gate_fix.pipeline, "busy", return_value=False):
            self.assertTrue(gate_fix.try_begin_fix("projA", "EP001"))
            try:
                self.assertFalse(gate_fix.try_begin_fix("projA", "EP001"))
                self.assertTrue(gate_fix.try_begin_fix("projA", "EP002"))
                gate_fix.end_fix("projA", "EP002")
                self.assertTrue(gate_fix.is_fixing("projA"))
            finally:
                gate_fix.end_fix("projA", "EP001")
            self.assertFalse(gate_fix.is_fixing("projA"))
            self.assertTrue(gate_fix.try_begin_fix("projA", "EP001"))

    def test_fix_lock_works_outside_workspace_context(self):
        # 非 HTTP 线程（无 workspace contextvar）也能正常加锁/解锁
        self.assertTrue(gate_fix.try_begin_fix("projA", "EP001"))
        try:
            self.assertFalse(gate_fix.try_begin_fix("projA", "EP001"))
        finally:
            gate_fix.end_fix("projA", "EP001")


class StreamingAskTest(unittest.TestCase):
    def test_ask_streams_deltas_and_collects_full_text(self):
        seen = []
        with (
            patch.object(llm, "stream", lambda messages, stage=None, tag="", override=None: iter(["第一段", "第二段"])),
            patch.object(llm, "finish_reason", return_value="stop"),
        ):
            out = gate_fix._ask([{"role": "user", "content": "x"}], BY_ID["storyboard"], "t", 10, on_delta=seen.append)
        self.assertEqual(seen, ["第一段", "第二段"])
        self.assertEqual(out, "第一段第二段")

    def test_ask_stream_length_finish_does_not_return_partial(self):
        with (
            patch.object(llm, "stream", lambda messages, stage=None, tag="", override=None: iter(["半截"])),
            patch.object(llm, "finish_reason", return_value="length"),
        ):
            with self.assertRaises(llm.LLMError):
                gate_fix._ask([{"role": "user", "content": "x"}], BY_ID["storyboard"], "t", 10, on_delta=lambda d: None)


class RunningResetTest(unittest.TestCase):
    def test_mark_idle_resets_only_running_status(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER) as ws:
                ws_dir = ws.projects / "proj1"
                ws_dir.mkdir(parents=True)
                (ws_dir / "short-drama.json").write_text(json.dumps({"title": "测试"}), encoding="utf-8")
                proj = Project.load("proj1")
                ep = proj.meta.setdefault("episodes", {}).setdefault("EP001", {})
                ep["storyboard"] = {"status": "running"}
                ep["assets"] = {"status": "passed"}
                ep["write"] = {"status": "draft"}
                proj.save()
                n = proj.mark_idle("EP001")
                self.assertEqual(n, 1)
                self.assertEqual(ep["storyboard"]["status"], "draft")
                self.assertEqual(ep["assets"]["status"], "passed")

    def test_pipeline_exception_does_not_leave_stage_running(self):
        st = BY_ID["storyboard"]
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, HEADER) as ws:
                ws_dir = ws.projects / "proj2"
                ws_dir.mkdir(parents=True)
                (ws_dir / "short-drama.json").write_text(json.dumps({"title": "测试"}), encoding="utf-8")
                (ws_dir / "剧集" / "EP001").mkdir(parents=True)
                (ws_dir / "剧集" / "EP001" / st.doc).write_text("旧分镜内容", encoding="utf-8")
                proj = Project.load("proj2")

                def boom(*a, **k):
                    raise IndexError("no such group")

                with (
                    patch.object(pipeline, "STAGES", [st]),
                    patch.object(Project, "can_run", return_value=True),
                    patch.object(pipeline, "plan", return_value=[st.id]),
                    patch.object(pipeline, "load_skill_for", lambda s: type("SK", (), {"body": lambda self: "规范", "digest": lambda self: "d"})()),
                    patch.object(pipeline, "build_prompt", lambda *a, **k: ([], {})),
                    patch.object(llm, "stream", lambda messages, stage=None, tag="", override=None, **kw: iter(["新分镜内容，足够长不会触发骨架判定，包含若干实际正文句子。"])),
                    patch.object(Project, "gate", boom),
                ):
                    with self.assertRaises(IndexError):
                        list(pipeline.run(proj, "EP001", mode="step", stage_id=st.id))
                rec = proj.meta["episodes"]["EP001"][st.id]
                self.assertNotEqual(rec.get("status"), "running")
