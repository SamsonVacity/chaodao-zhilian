"""图片出图限流重试与真实错误透传测试（针对 429 被包成 503 后报「Service Unavailable」的回归）。"""

import io
import json
import tempfile
import unittest
import urllib.error
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import images
from cdzl_drama.config import config
from cdzl_drama.project import Project
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


class ImageErrorTextAndRetryTest(unittest.TestCase):
    def test_error_text_prefers_nestjs_message_over_generic_error(self):
        raw = json.dumps({
            "message": "模型 sensenova-u1.6-lite 调用失败：HTTP 429: {\"error\":{\"message\":\"rps exhausted\"}}",
            "error": "Service Unavailable",
            "statusCode": 503,
        }, ensure_ascii=False).encode("utf-8")
        text = images._error_text(raw)
        self.assertIn("rps exhausted", text)
        self.assertNotEqual(text, "Service Unavailable")

        # 标准 OpenAI error 格式仍能提取
        self.assertEqual(
            images._error_text(b'{"error":{"message":"bad key"}}'),
            "bad key",
        )

    def test_post_image_preserves_http_status_code(self):
        payload = b'{"message":"upstream rps exhausted","error":"Too Many Requests","statusCode":429}'
        with patch.object(urllib.request, "urlopen", side_effect=urllib.error.HTTPError(
            "http://gw/v1/images/generations", 429, "Too Many Requests", {}, io.BytesIO(payload)
        )):
            with self.assertRaises(images.ImageError) as ctx:
                images._post_image("http://gw/v1/images/generations", b"{}", {"Content-Type": "application/json"})
        self.assertEqual(ctx.exception.code, 429)
        self.assertIn("rps exhausted", str(ctx.exception))

    def test_generate_retries_429_then_succeeds_without_burning_sequential_retries(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            calls = {"n": 0}

            def fake_call(prompt, tag=""):
                calls["n"] += 1
                if calls["n"] == 1:
                    raise images.ImageError("图片接口返回 429：rps exhausted", 429)
                return PNG

            with patch.object(config, "image_model", "img-m"), \
                 patch.object(config, "image_size", "1024x1024"), \
                 patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images, "RETRY_SLEEPS", (0, 0)), \
                 patch.object(images, "START_STAGGER_SEC", 0), \
                 patch.object(images, "_ensure_ep", return_value="EP001"), \
                 patch.object(images, "_call_one", side_effect=fake_call):
                g = images.generate(proj, "EP001", "image-prompts", "a portrait", "IMG-01", count=2)

            self.assertEqual(len(g["candidates"]), 2)
            self.assertTrue(all(c["ok"] for c in g["candidates"]))
            # 第一张重试了 1 次成功（共 2 次），第二张一次成功 → 合计 3 次调用
            self.assertEqual(calls["n"], 3)

    def test_count_is_clamped_to_one_two_three(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            with patch.object(config, "image_model", "img-m"), \
                 patch.object(config, "image_size", "1024x1024"), \
                 patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images, "START_STAGGER_SEC", 0), \
                 patch.object(images, "_ensure_ep", return_value="EP001"), \
                 patch.object(images, "_call_one", return_value=PNG) as m:
                for given, want in ((1, 1), (2, 2), (3, 3), (5, 3), (0, 3)):
                    m.reset_mock()
                    g = images.generate(proj, "EP001", "image-prompts", "a portrait", "IMG-01", count=given)
                    self.assertEqual(len(g["candidates"]), want, f"count={given}")
                    self.assertEqual(m.call_count, want)

    def test_non_retryable_400_fails_fast_without_retry(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            with patch.object(config, "image_model", "img-m"), \
                 patch.object(config, "image_size", "1024x1024"), \
                 patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images, "RETRY_SLEEPS", (0, 0)), \
                 patch.object(images, "START_STAGGER_SEC", 0), \
                 patch.object(images, "_ensure_ep", return_value="EP001"), \
                 patch.object(images, "_call_one", side_effect=images.ImageError("当前令牌无权访问图片模型", 403)) as m:
                with self.assertRaises(images.ImageError) as ctx:
                    images.generate(proj, "EP001", "image-prompts", "a portrait", "IMG-01", count=1)
                self.assertEqual(m.call_count, 1, "403 无权访问不应盲目重试")
            self.assertIn("无权访问", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
