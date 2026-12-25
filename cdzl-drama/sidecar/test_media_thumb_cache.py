"""矩阵缩略图与图片 HTTP 缓存（ETag / 304）测试。"""
import io
import pathlib
import tempfile
import unittest
from unittest import mock

from PIL import Image

from cdzl_drama import server

TMP_ROOT = pathlib.Path("D:/Sources/.test_tmp")


class _FakeHandler:
    def __init__(self, headers=None):
        self.headers = headers or {}
        self.wfile = io.BytesIO()
        self.status = None
        self.sent_headers = {}

    def send_response(self, code):
        self.status = code

    def send_header(self, k, v):
        self.sent_headers[k.lower()] = str(v)

    def end_headers(self):
        pass

    _err = server.Handler._err
    _send_file_stream = server.Handler._send_file_stream
    _serve_media = server.Handler._serve_media
    _thumb_for = server.Handler._thumb_for
    _THUMB_EXTS = server.Handler._THUMB_EXTS


class MediaThumbCacheTest(unittest.TestCase):
    def setUp(self):
        TMP_ROOT.mkdir(parents=True, exist_ok=True)
        self.td = tempfile.TemporaryDirectory(dir=str(TMP_ROOT))
        self.root = pathlib.Path(self.td.name)
        self.proj = self.root / "proj1"
        img_dir = self.proj / "剧集" / "EP001" / "制作成果" / "images"
        img_dir.mkdir(parents=True)
        self.rel = "剧集/EP001/制作成果/images/shot1.png"
        self.png = img_dir / "shot1.png"
        Image.new("RGB", (1600, 900), (200, 40, 40)).save(self.png, format="PNG")
        self.patch = mock.patch.object(server, "projects_dir", return_value=self.root)
        self.patch.start()

    def tearDown(self):
        self.patch.stop()
        self.td.cleanup()

    def _get(self, thumb=False, headers=None):
        h = _FakeHandler(headers)
        h._serve_media(self.proj / self.rel, proj_dir=self.proj, thumb=thumb)
        return h

    def test_thumb_small_and_cached(self):
        h1 = self._get(thumb=True)
        self.assertEqual(h1.status, 200)
        self.assertEqual(h1.sent_headers["content-type"], "image/webp")
        body = h1.wfile.getvalue()
        self.assertLess(len(body), len(self.png.read_bytes()) // 4)
        with Image.open(io.BytesIO(body)) as im:
            self.assertLessEqual(max(im.size), 640)
        # 再次请求命中同一缩略图文件，不重复生成
        h2 = self._get(thumb=True)
        self.assertEqual(h2.sent_headers["etag"], h1.sent_headers["etag"])
        self.assertEqual(h2.sent_headers["cache-control"], "private, no-cache")

    def test_etag_304_and_invalidation_on_change(self):
        first = self._get(thumb=True)
        etag = first.sent_headers["etag"]
        second = self._get(thumb=True, headers={"If-None-Match": etag})
        self.assertEqual(second.status, 304)
        self.assertEqual(second.wfile.getvalue(), b"")
        # 原图被替换（大小/mtime 变化）后，旧 ETag 不再命中 304
        import os
        import time
        Image.new("RGB", (1200, 1200), (0, 120, 0)).save(self.png, format="PNG")
        st = self.png.stat()
        os.utime(self.png, ns=(st.st_atime_ns, st.st_mtime_ns + 2_000_000_000))
        third = self._get(thumb=True, headers={"If-None-Match": etag})
        self.assertEqual(third.status, 200)
        self.assertNotEqual(third.sent_headers["etag"], etag)

    def test_original_untouched_and_thumb_fallback(self):
        orig = self._get(thumb=False)
        self.assertEqual(orig.wfile.getvalue(), self.png.read_bytes())
        self.assertIn("image/png", orig.sent_headers["content-type"])
        # 非图片扩展名即使 thumb=1 也回退原文件逻辑
        txt = self.proj / "note.txt"
        txt.write_text("hello", encoding="utf-8")
        h = _FakeHandler()
        h._serve_media(txt, proj_dir=self.proj, thumb=True)
        self.assertEqual(h.status, 200)
        self.assertEqual(h.wfile.getvalue(), b"hello")


if __name__ == "__main__":
    unittest.main()
