"""reasoning_effort 档位兼容：云端 override 不继承本地 none；上游拒档位时自动去参重发。"""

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
    def __init__(self, chunks):
        self._chunks = list(chunks)

    def read1(self, n=-1):
        return self._chunks.pop(0) if self._chunks else b""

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

    def test_cloud_override_omits_local_none(self):
        with mock.patch.object(llm, "_post_once") as p:
            p.return_value = _FakeResp([SSE_OK])
            ov = cloud_upgrade.cloud_override(STAGES[0])
            out = "".join(llm.stream([{"role": "user", "content": "hi"}], override=ov))
        self.assertEqual(out, "修好")
        self.assertEqual(p.call_count, 1)
        self.assertEqual(p.call_args.kwargs["reasoning_effort"], "")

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
