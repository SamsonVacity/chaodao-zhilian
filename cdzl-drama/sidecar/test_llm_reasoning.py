"""reasoning_effort 档位兼容：云端 override 默认 low、不继承本地 none；上游拒档位时自动去参重发。"""

import json
import os
import sys
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from cdzl_drama import cloud_upgrade, llm  # noqa: E402
from cdzl_drama.config import config  # noqa: E402
from cdzl_drama.stages import STAGES  # noqa: E402

GATEWAY_WRAPPED_400 = llm.LLMError(
    '模型接口 503：{"message":"模型 glm-5.3 调用失败：HTTP 400: {\\"error\\":{\\"message\\":'
    '\\"field ReasoningEffort invalid, should be one of: low, high, max\\",\\"param\\":'
    '\\"reasoning_effort\\"}}","error":"Service Unavailable","statusCode":503}'
)

SSE_OK = (
    'data: {"choices":[{"delta":{"content":"修好"},"finish_reason":null}]}\n\n'
    'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n'
    'data: [DONE]\n\n'
).encode("utf-8")


class _FakeResp:
    def __init__(self, chunks, raw: bytes = b""):
        self._chunks = list(chunks)
        self._raw = raw

    def read1(self, n=-1):
        return self._chunks.pop(0) if self._chunks else b""

    def read(self, n=-1):
        return self._raw

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class ReasoningEffortTests(unittest.TestCase):
    def setUp(self):
        self._old = (config.llm_reasoning_effort, config.llm_base_url, config.llm_api_key,
                     config.llm_model, config.cloud_model, config.cloud_base_url,
                     config.cloud_api_key, config.llm_backup_base_url)
        config.llm_reasoning_effort = "none"
        config.llm_base_url = "http://127.0.0.1:18003/v1"
        config.llm_api_key = "sk-test"
        config.llm_model = "local-model"
        config.cloud_model = "glm-5.3"
        config.cloud_base_url = "http://127.0.0.1:18003/v1"
        config.cloud_api_key = "sk-test"
        config.llm_backup_base_url = ""

    def tearDown(self):
        (config.llm_reasoning_effort, config.llm_base_url, config.llm_api_key,
         config.llm_model, config.cloud_model, config.cloud_base_url,
         config.cloud_api_key, config.llm_backup_base_url) = self._old

    def test_cloud_override_defaults_low_not_local_none(self):
        with mock.patch.dict(os.environ):
            os.environ.pop("DRAMA_CLOUD_REASONING_EFFORT", None)
            with mock.patch.object(llm, "_post_once") as p:
                p.return_value = _FakeResp([SSE_OK])
                ov = cloud_upgrade.cloud_override(STAGES[0])
                out = "".join(llm.stream([{"role": "user", "content": "hi"}], override=ov))
        self.assertEqual(out, "修好")
        self.assertEqual(p.call_count, 1)
        self.assertEqual(p.call_args.kwargs["reasoning_effort"], "low")

    def test_local_none_rejected_then_retried_without_param(self):
        calls = []

        def fake_post_once(*args, **kwargs):
            eff = kwargs.get("reasoning_effort")
            calls.append(eff)
            if eff:
                raise GATEWAY_WRAPPED_400
            return _FakeResp([SSE_OK])

        with mock.patch.object(llm, "_post_once", side_effect=fake_post_once):
            out = "".join(llm.stream([{"role": "user", "content": "hi"}]))
        self.assertEqual(out, "修好")
        self.assertEqual(calls, ["none", ""])

    def test_explicit_override_effort_passed_and_payload_built(self):
        payloads = []

        class FakeHTTPErrorResp:
            pass

        def fake_urlopen(req, timeout=None):
            payloads.append(json.loads(req.data.decode("utf-8")))
            return _FakeResp([SSE_OK])

        with mock.patch.object(llm.urllib.request, "urlopen", side_effect=fake_urlopen):
            out = "".join(llm.stream(
                [{"role": "user", "content": "hi"}],
                override={"model": "glm-5.3", "reasoning_effort": "low"},
            ))
        self.assertEqual(out, "修好")
        self.assertEqual(payloads[0].get("reasoning_effort"), "low")

    def test_non_reasoning_400_does_not_drop_and_retry(self):
        with mock.patch.object(llm, "_post_once", side_effect=llm.LLMError("模型接口 400：bad model name")) as p:
            with self.assertRaises(llm.LLMError):
                "".join(llm.stream([{"role": "user", "content": "hi"}]))
        self.assertEqual(p.call_count, 1)


if __name__ == "__main__":
    unittest.main()


class HttpErrorBodyFormatTest(unittest.TestCase):
    def _raise_http(self, code: int, body: str):
        import io
        import urllib.error

        def fake_urlopen(req, timeout=None):
            raise urllib.error.HTTPError(req.full_url, code, "err", {}, io.BytesIO(body.encode("utf-8")))

        with mock.patch.object(llm.urllib.request, "urlopen", side_effect=fake_urlopen):
            return llm._post_once("http://gw/v1", "k", "m", 16, "openai", [], False, True, "")

    def test_gateway_503_json_extracts_inner_message_only(self):
        inner = "渠道「本地推理」（192.168.31.188:10100）网络不可达：目标主机可能未开机或未接入局域网（EHOSTUNREACH）。"
        payload = json.dumps({"message": inner, "error": "Service Unavailable", "statusCode": 503}, ensure_ascii=False)
        with self.assertRaises(llm._TransportError) as ctx:
            self._raise_http(503, payload)
        msg = str(ctx.exception)
        self.assertIn(inner, msg)
        self.assertNotIn('{"message"', msg)
        self.assertNotIn("Service Unavailable", msg)
        self.assertTrue(ctx.exception.retryable)

    def test_non_json_body_kept_as_fallback(self):
        with self.assertRaises(llm._TransportError) as ctx:
            self._raise_http(502, "Bad Gateway plain text")
        self.assertIn("Bad Gateway plain text", str(ctx.exception))


class RealProbeTest(unittest.TestCase):
    def setUp(self):
        self._old = (config.llm_base_url, config.llm_api_key, config.llm_model, config.llm_provider)
        config.llm_base_url = "http://127.0.0.1:18003/v1"
        config.llm_api_key = "sk-test"
        config.llm_model = "local:test-model"

    def tearDown(self):
        config.llm_base_url, config.llm_api_key, config.llm_model, config.llm_provider = self._old

    def _route(self, models_ids, chat_behavior):
        seen = []

        def fake_urlopen(req, timeout=None):
            seen.append(req.full_url)
            if req.full_url.endswith("/models"):
                return _FakeResp([], raw=json.dumps({"data": [{"id": m} for m in models_ids]}).encode("utf-8"))
            res = chat_behavior(req)
            if isinstance(res, Exception):
                raise res
            return res

        return fake_urlopen, seen

    def test_probe_does_real_chat_call_for_stage_model(self):
        target = "local:qwen4-stage"
        fu, seen = self._route(
            [target, "glm-5.3"],
            lambda req: (_ for _ in ()).throw(AssertionError("model mismatch")) if json.loads(req.data)["model"] != target
            else _FakeResp([], raw=b'{"choices":[{"message":{"content":"ok"},"finish_reason":"stop"}]}'),
        )
        with mock.patch.object(llm.urllib.request, "urlopen", side_effect=fu):
            r = llm.probe(target)
        self.assertTrue(r["ok"], r)
        self.assertEqual(r["checked_model"], target)
        self.assertTrue(any(u.endswith("/chat/completions") for u in seen), seen)

    def test_probe_rejects_unauthorized_model_without_chat(self):
        fu, seen = self._route(["glm-5.3"], lambda req: self.fail("chat should not be called"))
        with mock.patch.object(llm.urllib.request, "urlopen", side_effect=fu):
            r = llm.probe("local:not-allowed")
        self.assertFalse(r["ok"])
        self.assertIn("无权使用", r["error"])
        self.assertFalse(any(u.endswith("/chat/completions") for u in seen))

    def test_probe_chat_503_returns_clean_message(self):
        import io
        import urllib.error

        inner = "渠道「本地推理」（192.168.31.188:10100）网络不可达：目标主机可能未开机。"

        def chat(req):
            return urllib.error.HTTPError(
                req.full_url, 503, "err", {},
                io.BytesIO(json.dumps({"message": inner, "error": "Service Unavailable", "statusCode": 503}).encode("utf-8")),
            )

        fu, _ = self._route(["local:test-model"], chat)
        with mock.patch.object(llm.urllib.request, "urlopen", side_effect=fu):
            r = llm.probe()
        self.assertFalse(r["ok"])
        self.assertIn(inner, r["error"])
        self.assertNotIn('{"message"', r["error"])
        self.assertNotIn("Service Unavailable", r["error"])
