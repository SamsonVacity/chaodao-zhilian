"""云端思考型模型回归：默认 low 与预算下限、思考期即时停止断流、思考兜底不落盘。"""

from __future__ import annotations

import base64
import json
import os
import pathlib
import tempfile
import threading
import unittest
from unittest import mock

from cdzl_drama import cloud_upgrade, llm, pipeline
from cdzl_drama.config import config
from cdzl_drama.project import META_FILE, Project
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = base64.urlsafe_b64encode(b"cloud-abort-test-owner").decode("ascii").rstrip("=")


class _FakeStreamResp:
    """模拟带 read1 的流式响应，记录被消费了多少块以及是否被关闭。"""

    def __init__(self, chunks):
        self._chunks = list(chunks)
        self.read_count = 0
        self.closed = False

    def read1(self, n=-1):
        self.read_count += 1
        return self._chunks.pop(0) if self._chunks else b""

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.closed = True
        return False


def _sse_line(obj) -> bytes:
    return ("data: " + json.dumps(obj, ensure_ascii=False) + "\n\n").encode("utf-8")


class _WatchProgress(dict):
    """progress 字典被 _gen_attempt 累计 thinking_chars 时模拟用户点下停止。"""

    def __init__(self, stop_ev, threshold=30):
        super().__init__()
        self._stop_ev = stop_ev
        self._threshold = threshold

    def __setitem__(self, k, v):
        super().__setitem__(k, v)
        if k == "thinking_chars" and isinstance(v, int) and v >= self._threshold:
            self._stop_ev.set()


def _drain_gen(gen):
    events = []
    while True:
        try:
            events.append(next(gen))
        except StopIteration as stop:
            return events, (stop.value or {})


def _make_project(root: pathlib.Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo-abort"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "测试", "format": {"episode_count": 1}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / META_FILE).write_text(
            json.dumps(
                {"id": "demo-abort", "title": "测试", "brief": {}, "episodes": {"EP001": {}}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        proj = Project.load("demo-abort")
        proj.ep_dir("EP001").mkdir(parents=True, exist_ok=True)
        return proj


class CloudOverrideBudgetTest(unittest.TestCase):
    def test_default_low_and_env_override(self):
        with mock.patch.dict(os.environ):
            os.environ.pop("DRAMA_CLOUD_REASONING_EFFORT", None)
            ov = cloud_upgrade.cloud_override(BY_ID["assets"])
            self.assertEqual(ov["reasoning_effort"], "low")
            self.assertGreaterEqual(ov["max_tokens"], 24576)

            os.environ["DRAMA_CLOUD_REASONING_EFFORT"] = "HIGH"
            self.assertEqual(cloud_upgrade.cloud_override(BY_ID["assets"])["reasoning_effort"], "high")

            for off_val in ("off", "omit", "default"):
                os.environ["DRAMA_CLOUD_REASONING_EFFORT"] = off_val
                self.assertEqual(cloud_upgrade.cloud_override(BY_ID["assets"])["reasoning_effort"], "")

    def test_max_tokens_floor_and_global_cap(self):
        with mock.patch.dict(os.environ), \
             mock.patch.object(config, "llm_max_tokens_cap", 0):
            os.environ.pop("DRAMA_CLOUD_MIN_MAX_TOKENS", None)
            self.assertEqual(cloud_upgrade.cloud_override(BY_ID["assets"])["max_tokens"], 24576)

            os.environ["DRAMA_CLOUD_MIN_MAX_TOKENS"] = "30000"
            self.assertEqual(cloud_upgrade.cloud_override(BY_ID["assets"])["max_tokens"], 30000)

        # 显式配置了全局上限 cap 时仍尊重用户封顶
        with mock.patch.dict(os.environ, {"DRAMA_CLOUD_MIN_MAX_TOKENS": "24576"}), \
             mock.patch.object(config, "llm_max_tokens_cap", 20000):
            self.assertEqual(cloud_upgrade.cloud_override(BY_ID["assets"])["max_tokens"], 20000)


class StreamControlTest(unittest.TestCase):
    def tearDown(self):
        llm.set_stream_hooks()
        llm._set_finish_reason("")

    def test_stop_during_reasoning_aborts_immediately_and_closes_socket(self):
        # 上游持续只吐思考块、永远没正文（线上 glm-5.3 卡死场景）
        chunks = [_sse_line({"choices": [{"delta": {"reasoning_content": f"思考片段{i}" * 20}}]}) for i in range(200)]
        fake_resp = _FakeStreamResp(chunks)
        stop_ev = threading.Event()
        # 每个思考块约 60 字符，累计超过 30 字即触发停止（约第 1~2 个块）
        progress = _WatchProgress(stop_ev, threshold=30)

        stage = BY_ID["assets"]
        with mock.patch.object(llm, "_post", return_value=fake_resp):
            evs, res = _drain_gen(pipeline._gen_attempt(
                [{"role": "user", "content": "hi"}], stage, "test:assets:EP001", stop_ev,
                override={"model": "glm-5.3", "max_tokens": 24576}, progress=progress,
            ))

        self.assertTrue(res["aborted"], f"应立即判定为用户中止：{res}")
        self.assertFalse(res["transport"])
        self.assertEqual(res["text"], "")
        self.assertEqual(evs, [], "思考阶段不应伪产出正文 delta")
        self.assertTrue(fake_resp.closed, "中止后必须立即关闭上游响应连接")
        self.assertLess(fake_resp.read_count, 20, "命中停止后不得把剩余思考块读完")
        self.assertIsNone(getattr(llm._stream_hooks, "stop_event", None), "线程局部停止钩子必须复位")

        # 同一线程紧接着跑一次正常请求：不应被上一次的 stop_ev 误杀
        ok_chunks = [
            _sse_line({"choices": [{"delta": {"content": "正常正文"}}]}),
            _sse_line({"choices": [{"delta": {}, "finish_reason": "stop"}]}),
            b"data: [DONE]\n\n",
        ]
        with mock.patch.object(llm, "_post", return_value=_FakeStreamResp(ok_chunks)):
            self.assertEqual("".join(llm.stream([{"role": "user", "content": "hi"}])), "正常正文")

    def test_gateway_fallback_patch_and_length_not_emitted(self):
        chunks = [
            _sse_line({"id": "chatcmpl-1", "choices": [{"delta": {"reasoning_content": "这是思考草稿，不是正文"}}]}),
            _sse_line({"id": "chatcmpl-1", "choices": [{"delta": {}, "finish_reason": "length"}]}),
            # 网关发现正文为空时补发的伪 content 补丁
            _sse_line({"id": "chatcmpl-thinking-999", "choices": [{"delta": {"content": "这是思考草稿，不是正文"}}]}),
            b"data: [DONE]\n\n",
        ]
        with mock.patch.object(llm, "_post", return_value=_FakeStreamResp(chunks)):
            out = "".join(llm.stream([{"role": "user", "content": "hi"}]))
        self.assertEqual(out, "", "length 截断时思考兜底内容绝不能当正文吐出")
        self.assertEqual(llm.finish_reason(), "length")

    def test_normal_finish_reasoning_fallback_still_works(self):
        # 保留 qwen3 正常结束但 content 全空时的原有兜底行为
        chunks = [
            _sse_line({"id": "c1", "choices": [{"delta": {"reasoning_content": "正文在思考里"}}]}),
            _sse_line({"id": "c1", "choices": [{"delta": {}, "finish_reason": "stop"}]}),
            b"data: [DONE]\n\n",
        ]
        with mock.patch.object(config, "llm_fallback_reasoning", True), \
             mock.patch.object(llm, "_post", return_value=_FakeStreamResp(chunks)):
            self.assertEqual("".join(llm.stream([{"role": "user", "content": "hi"}])), "正文在思考里")


class PipelineCloudGuardTest(unittest.TestCase):
    def test_manual_cloud_length_never_writes_doc_and_step_start_shows_cloud_model(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            with bind_workspace(root, HEADER):
                proj = _make_project(root)
                stage = BY_ID["develop"]
                original = "# 分集大纲\n\n" + "原有合格内容。" * 60
                proj.write_doc(stage, "EP001", original)

                sse = (
                    _sse_line({"choices": [{"delta": {"content": "写到一半的云端稿"}}]})
                    + _sse_line({"choices": [{"delta": {}, "finish_reason": "length"}]})
                    + b"data: [DONE]\n\n"
                )
                fake_gate = {
                    "ok": True, "reasons": [], "issues": [], "warnings": [],
                    "blocked_by": [], "missing": [], "official": {"available": True, "code": 0},
                }
                with mock.patch.dict(os.environ, {"DRAMA_CLOUD_MIN_MAX_TOKENS": "24576"}), \
                     mock.patch.object(config, "cloud_allow", True), \
                     mock.patch.object(config, "cloud_model", "glm-5.3"), \
                     mock.patch.object(config, "llm_max_tokens_cap", 0), \
                     mock.patch.object(llm, "_post", return_value=_FakeStreamResp([sse])), \
                     mock.patch.object(proj, "gate", return_value=fake_gate):
                    evs = list(pipeline.run(proj, "EP001", mode="step", stage_id="develop", use_cloud=True))

                done = [p for e, p in evs if e == "pipeline_done"][-1]
                self.assertEqual(done["status"], "error")
                self.assertIn("被截断", done["reason"])
                self.assertTrue(any(e == "step_error" for e, _ in evs))
                step_start = [p for e, p in evs if e == "step_start"][0]
                self.assertEqual(step_start["model"], "glm-5.3")
                self.assertEqual(step_start["max_tokens"], 24576)
                self.assertEqual(proj.read_doc(stage, "EP001"), original, "云端截断稿绝不能覆盖原稿")


class RateLimitRetryTest(unittest.TestCase):
    def tearDown(self):
        llm.set_stream_hooks()

    def _http_429_exc(self, url="http://gw/v1/chat/completions"):
        import io
        import urllib.error

        body = json.dumps(
            {"message": '模型 glm-5.3 调用失败：HTTP 429: {"error":{"message":"resource pool instance tpm exhausted","code":"8"}}',
             "error": "Service Unavailable", "statusCode": 503},
            ensure_ascii=False,
        ).encode("utf-8")
        return urllib.error.HTTPError(url, 503, "Service Unavailable", {}, io.BytesIO(body))

    def test_cloud_override_rate_limit_retried_then_succeeds(self):
        ok_sse = (
            _sse_line({"choices": [{"delta": {"content": "正文OK"}, "finish_reason": "stop"}]})
            + b"data: [DONE]\n\n"
        )
        with mock.patch.object(llm, "_RATE_LIMIT_RETRY_DELAYS", (0.01, 0.01, 0.01)), \
             mock.patch.object(llm.urllib.request, "urlopen", side_effect=[
                 self._http_429_exc(), self._http_429_exc(), _FakeStreamResp([ok_sse]),
             ]) as uo:
            ov = cloud_upgrade.cloud_override(BY_ID["assets"])
            ov["model"] = "glm-5.3"
            ov["base_url"] = "http://gw/v1"
            ov["api_key"] = "sk-test"
            out = "".join(llm.stream([{"role": "user", "content": "hi"}], override=ov))
        self.assertEqual(out, "正文OK")
        self.assertEqual(uo.call_count, 3)
        self.assertEqual(json.loads(uo.call_args_list[-1][0][0].data)["reasoning_effort"], "low")

    def test_persistent_rate_limit_gives_clean_nested_message(self):
        with mock.patch.object(llm, "_RATE_LIMIT_RETRY_DELAYS", (0.01, 0.01)), \
             mock.patch.object(llm.urllib.request, "urlopen", side_effect=[self._http_429_exc() for _ in range(5)]) as uo:
            with self.assertRaises(llm.LLMError) as ctx:
                list(llm.stream(
                    [{"role": "user", "content": "hi"}],
                    override={"model": "glm-5.3", "base_url": "http://gw/v1", "api_key": "k"},
                ))
        self.assertEqual(uo.call_count, 3, "初始 1 次 + 2 次重试后放弃")
        msg = str(ctx.exception)
        self.assertIn("HTTP 429：resource pool instance tpm exhausted", msg)
        self.assertNotIn('{"error"', msg)

    def test_rate_limit_wait_aborted_by_stop_event(self):
        stop_ev = threading.Event()
        stop_ev.set()
        with mock.patch.object(llm, "_RATE_LIMIT_RETRY_DELAYS", (30.0,)), \
             mock.patch.object(llm.urllib.request, "urlopen", side_effect=[self._http_429_exc()]) as uo:
            with self.assertRaises(llm.StreamAborted):
                list(llm.stream(
                    [{"role": "user", "content": "hi"}],
                    override={"model": "glm-5.3", "base_url": "http://gw/v1", "api_key": "k"},
                    stop_event=stop_ev,
                ))
        self.assertEqual(uo.call_count, 1, "退避被停止打断，不再多发请求")


if __name__ == "__main__":
    unittest.main()
