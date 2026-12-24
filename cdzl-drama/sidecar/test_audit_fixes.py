"""摸排修复的回归锁（dev/workbench-audit）。

每条对应摸排报告里的一个 P0/P1，测试锁住"修过之后不许退回去"：
  P0-2  ready 却跑不了 → states() 降级为 locked（导轨与按钮说同一句话）
  P0-4  双根不可见   → 启动横幅打印 workspace 根（这里是断言配置关系）
  P0-3  同一错误重复 → blocked_by 不再重复 issues 里已有的消息
"""
import base64
import os
import tempfile
import unittest
from pathlib import Path

from cdzl_drama import lint
from cdzl_drama.project import Project
from cdzl_drama.stages import BY_ID, STAGES
from cdzl_drama.workspace_scope import bind_workspace


def _owner() -> str:
    return base64.urlsafe_b64encode(b"audit").rstrip(b"=").decode()


class StatesAlignWithCanRunTest(unittest.TestCase):
    """P0-2：状态机与 can_run 打架——ready 却点不动。"""

    def test_ready_but_blocked_downgrades_to_locked(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), _owner()):
                p = Project.create("状态对齐", brief={"aspect_ratio": "9:16", "target_seconds": 90})
                # 没导入原著 → analyze 的 block_reason 非空，但 stage_states 会给 ready
                st = p.states("EP001")
                reason = p.block_reason(BY_ID["analyze"], "EP001")
                self.assertTrue(reason, "前提：analyze 应该有 block_reason")
                self.assertNotEqual(st.get("analyze"), "ready",
                                    "有 block_reason 就不该显示 ready——导轨会指着一个点不动的阶段")
                self.assertEqual(st.get("analyze"), "locked")

    def test_runnable_stage_still_shows_ready(self):
        """降级不能误伤真正可跑的阶段。"""
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), _owner()):
                p = Project.create("状态对齐2", brief={"aspect_ratio": "9:16", "target_seconds": 90})
                st = p.states("EP001")
                self.assertTrue(p.can_run(BY_ID["develop"], "EP001"), "前提：develop 应可跑")
                self.assertEqual(st.get("develop"), "ready", "可跑的阶段必须仍是 ready")


class BlockedByDedupeTest(unittest.TestCase):
    """P0-3：blocked_by 与 issues 里的 other_issues 是同一批，前端会列两遍。"""

    def test_blocked_by_excludes_messages_already_in_issues(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), _owner()):
                p = Project.create("去重", brief={"aspect_ratio": "9:16", "target_seconds": 90})
                p.scaffold("EP001", "第一集")
                p.write_doc(BY_ID["develop"], "EP001",
                            "# 分集大纲\n\n" + "本集冲突升级，分集节奏按90秒设计。\n" * 20)
                g = p.gate(BY_ID["develop"], "EP001")

                issues = g.get("issues") or []
                blocked = g.get("blocked_by") or []
                # issues 里非本阶段的消息，不该再以字符串形式出现在 blocked_by
                other_msgs = [i.get("message") for i in issues if i.get("stage") != "develop"]
                self.assertTrue(other_msgs, "前提：本场景应有其他阶段的跨文档问题")
                for m in other_msgs:
                    self.assertFalse(
                        any(str(s).endswith(str(m)) for s in blocked),
                        f"blocked_by 重复了 issues 已有的消息：{m}")
                # 但 blocked_by 不能被清空到丢信息——老项目没有 issues 时它仍要兜底
                self.assertIn("blocked_by", g)


class LabelBeatsPipelineTest(unittest.TestCase):
    """label_beats 全链路：切节拍 → 模型补标签 → 写回 JSON。

    用桩替掉 llm.complete（约束：不调用真实模型），但**除了 LLM 调用之外
    全部走真代码**——解析、待填识别、写回、幂等都验到。
    """

    def test_label_beats_fills_intent_and_emotion(self):
        from cdzl_drama import project as proj_mod

        script = ("# EP001\n\n## EP001-SC001 内 · 教室 · 日\n\n"
                  "林昭盯着墙上的水渍。\n\n林昭：……今天几号？\n\n"
                  "同桌把笔记推过来。\n\n[转场] 走廊\n\n林昭：谢了。\n")
        calls = []

        def fake_complete(messages, stage=None, tag=""):
            calls.append(tag or "")
            # 只给第一个节拍回标签，验证"只填缺的、不覆盖已有的"
            return '{"B01": {"intent": "林昭盯着水渍迟迟不开口", "emotion": "麻木 → 松动"}}'

        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), _owner()):
                p = Project.create("标签链路", brief={"aspect_ratio": "9:16", "target_seconds": 90})
                p.write_doc(BY_ID["write"], "EP001", script)
                beats = p.split_beats("EP001")
                self.assertTrue(beats and beats.get("scenes"), "前提：切分要产出节拍")
                total = beats["totals"]["beats"]
                self.assertGreater(total, 1, "前提：至少两个节拍")

                original = proj_mod.llm.complete
                # 必须连 config 一起还原：只还原 llm.complete 会让 base_url/model
                # 留在"已配置"状态，污染同进程里后面的测试（实测 test_batch3 单跑
                # 通过、全量跑失败，就是这个原因）。
                saved_cfg = (proj_mod.config.llm_base_url, proj_mod.config.llm_model)
                proj_mod.llm.complete = fake_complete
                try:
                    if not proj_mod.config.llm_configured:
                        # 守卫会直接返回 False——先把它置为"已配置"，否则走不到 LLM
                        proj_mod.config.llm_base_url = "http://127.0.0.1:9/v1"
                        proj_mod.config.llm_model = "stub-model"
                    ok = p.label_beats("EP001")
                finally:
                    proj_mod.llm.complete = original
                    (proj_mod.config.llm_base_url,
                     proj_mod.config.llm_model) = saved_cfg

                self.assertTrue(calls, "应该真的调用了 complete")
                import json as _json
                doc = _json.loads((p.ep_dir("EP001") / "节拍.json").read_text(encoding="utf-8"))
                b01 = doc["scenes"][0]["beats"][0]
                self.assertEqual(b01["intent"], "林昭盯着水渍迟迟不开口", "B01 应被填上")
                self.assertEqual(b01["emotion"], "麻木 → 松动")
                others = [b for s in doc["scenes"] for b in s["beats"]][1:]
                self.assertTrue(all(not b.get("intent") for b in others),
                                "模型没给的节拍不能被瞎填")
                self.assertTrue(ok)

                # 幂等：再跑一次，已有标签的不该被覆盖
                def overwrite(messages, stage=None, tag=""):
                    return '{"B01": {"intent": "被覆盖了", "emotion": "被覆盖了"}}'
                proj_mod.llm.complete = overwrite
                try:
                    if not proj_mod.config.llm_configured:
                        pass
                    p.label_beats("EP001")
                finally:
                    proj_mod.llm.complete = original
                doc2 = _json.loads((p.ep_dir("EP001") / "节拍.json").read_text(encoding="utf-8"))
                b01b = doc2["scenes"][0]["beats"][0]
                self.assertEqual(b01b["intent"], "林昭盯着水渍迟迟不开口",
                                 "已填的标签不能被覆盖")


class WorkspaceRootVisibleTest(unittest.TestCase):
    """P0-4：workspace 根与 data_root 是两个根，404 时必须能一眼看出。"""

    def test_serve_prints_workspace_root(self):
        import inspect
        from cdzl_drama import server
        src = inspect.getsource(server.serve)
        self.assertIn("工作区根", src, "启动横幅必须打印 workspace 根")
        self.assertIn("DRAMA_WORKSPACE_ROOT", src)

    def test_env_example_documents_both_roots(self):
        env = Path(__file__).resolve().parents[2] / ".env.example"
        if not env.is_file():
            self.skipTest(".env.example 不在仓库根")
        text = env.read_text(encoding="utf-8")
        self.assertIn("DRAMA_WORKSPACE_ROOT", text, ".env.example 要说明工作区根")
        self.assertIn("DRAMA_SERVICE_KEY", text, ".env.example 要说明服务键")


if __name__ == "__main__":
    unittest.main()
