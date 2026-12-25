"""翻译思考进度透传（thinking SSE 事件）与钩子清理测试。"""

import unittest
from types import SimpleNamespace
from unittest.mock import patch

from cdzl_drama import llm, server, translate


class _DummyBeat:
    def set(self):
        pass


class TranslateThinkingTest(unittest.TestCase):
    def test_translate_stream_sets_and_clears_reasoning_hook(self):
        seen_hooks = []

        def fake_stream(messages, stage=None, tag=""):
            cb = llm._stream_hooks.on_reasoning
            seen_hooks.append(cb)
            if cb:
                cb("思考一下 ")
                cb("再思考一下")
            yield "译文"

        with patch.object(llm, "stream", side_effect=fake_stream):
            got_think = []
            out = "".join(translate.translate_stream("hello", on_reasoning=got_think.append))

        self.assertEqual(out, "译文")
        self.assertEqual(got_think, ["思考一下 ", "再思考一下"])
        self.assertIsNotNone(seen_hooks[0])
        self.assertIsNone(llm._stream_hooks.on_reasoning)

    def test_run_translate_emits_thinking_without_mixing_into_done(self):
        events = []

        def fake_stream(messages, stage=None, tag=""):
            cb = llm._stream_hooks.on_reasoning
            for _ in range(5):
                if cb:
                    cb("想")
            yield "你好"

        fake_self = SimpleNamespace(
            _sse_open=lambda: None,
            _sse=lambda ev, data: events.append((ev, data)),
        )
        with patch.object(server, "_start_heartbeat", return_value=_DummyBeat()), \
             patch.object(server.config, "sse_heartbeat", 5), \
             patch.object(llm, "finish_reason", return_value="stop"), \
             patch.object(llm, "stream", side_effect=fake_stream):
            server.Handler._run_translate(fake_self, SimpleNamespace(meta={"id": "p1"}), "EP001", {"text": "hi"})

        kinds = [k for k, _ in events]
        self.assertIn("thinking", kinds)
        self.assertIn("delta", kinds)
        self.assertEqual(kinds[-1], "done")
        done_text = events[-1][1]["text"]
        self.assertEqual(done_text, "你好")
        think_list = [d for k, d in events if k == "thinking"]
        self.assertEqual(think_list[0]["chars"], 1)  # 首帧立即发，让前端马上切到「模型思考中」
        self.assertEqual(think_list[-1]["chars"], 5)  # 结束前补发最新计数，不被节流吞掉
        self.assertLess(kinds.index("thinking"), kinds.index("delta"))


if __name__ == "__main__":
    unittest.main()
