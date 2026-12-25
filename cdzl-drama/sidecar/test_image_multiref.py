"""多参考图出图（ref_rels）与自动降级单底图测试。"""

import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import images
from cdzl_drama.config import config
from cdzl_drama.project import Project
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


class MultiRefImagesTest(unittest.TestCase):
    def _run_gen(self, proj, tmp, **kw):
        pool_all = [
            {"rel": "剧集/EP001/制作成果/images/hero.png", "ep": "EP001"},
            {"rel": "剧集/EP002/制作成果/images/room.png", "ep": "EP002"},
        ]

        # 让两个参考图文件在磁盘上真实存在
        for r in pool_all:
            fp = proj.path / r["rel"]
            fp.parent.mkdir(parents=True, exist_ok=True)
            fp.write_bytes(PNG)

        def fake_list(p, ep_filter=""):
            recs = [r for r in pool_all if not ep_filter or r["ep"] == ep_filter]
            return {"images": recs, "count": len(recs)}

        with patch.object(config, "image_model", "img-m"), \
             patch.object(config, "image_size", "1024x1024"), \
             patch.object(config, "image_style_suffix", ""), \
             patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
             patch.object(config, "effective_image_key", return_value="k"), \
             patch.object(images, "START_STAGGER_SEC", 0), \
             patch.object(images, "RETRY_SLEEPS", (0,)), \
             patch.object(images, "_ensure_ep", return_value=kw.pop("_ep", "EP001")), \
             patch.object(images, "list_saved", side_effect=fake_list):
            return images.generate(proj, "EP001", "image-prompts", "two characters in room", "IMG-1", **kw)

    def test_multi_ref_posts_two_images_with_role_anchor(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            seen = []

            def fake_ex(prompt, tag="", seed=None, ref_bytes=None, ref_name="ref.png", ref_list=None):
                seen.append((prompt, ref_list))
                return PNG

            with patch.object(images, "_call_one_ex", side_effect=fake_ex):
                g = self._run_gen(
                    proj, tmp, count=2,
                    ref_rels=["剧集/EP001/制作成果/images/hero.png", "剧集/EP002/制作成果/images/room.png"],
                    ref_roles=["角色", "场景"],
                )
            self.assertTrue(g["ok"])
            self.assertFalse(g["ref_fallback"])
            self.assertEqual(len(g["ref_rels"]), 2, "允许跨集引用已确认的参考设定图")
            self.assertTrue(all(s[1] is not None and len(s[1]) == 2 for s in seen))
            self.assertIn("角色外观锚点", seen[0][0])
            self.assertIn("场景空间锚点", seen[0][0])

    def test_single_ref_keeps_legacy_5_arg_call(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            seen = []

            def fake_ex(prompt, tag="", seed=None, ref_bytes=None, ref_name="ref.png"):
                seen.append((ref_bytes is not None, ref_name))
                return PNG

            with patch.object(images, "_call_one_ex", side_effect=fake_ex):
                g = self._run_gen(
                    proj, tmp, count=1,
                    ref_rels=["剧集/EP001/制作成果/images/hero.png"],
                )
            self.assertFalse(g["ref_fallback"])
            self.assertEqual(seen, [(True, "hero.png")])

    def test_fallback_to_first_ref_when_channel_rejects_multi(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            calls = {"multi": 0, "single": 0}

            def fake_ex(prompt, tag="", seed=None, ref_bytes=None, ref_name="ref.png", ref_list=None):
                if ref_list is not None and len(ref_list) > 1:
                    calls["multi"] += 1
                    raise images.MultiRefUnsupportedError("不支持多图", 400)
                calls["single"] += 1
                return PNG

            with patch.object(images, "_call_one_ex", side_effect=fake_ex):
                g = self._run_gen(
                    proj, tmp, count=1,
                    ref_rels=["剧集/EP001/制作成果/images/hero.png", "剧集/EP002/制作成果/images/room.png"],
                )
            self.assertTrue(g["ref_fallback"])
            self.assertTrue(g["ref_note"])
            self.assertTrue(all(c["ref_fallback"] for c in g["candidates"]))
            self.assertEqual(calls, {"multi": 1, "single": 1})

    def test_more_than_4_refs_rejected_and_missing_ref_404(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = Project(ws.projects / "p", {"id": "p"})
            proj.path.mkdir(parents=True, exist_ok=True)
            with self.assertRaises(images.ImageError) as ctx:
                self._run_gen(proj, tmp, ref_rels=[f"r{i}" for i in range(5)])
            self.assertEqual(ctx.exception.code, 400)
            with self.assertRaises(images.ImageError) as ctx2:
                self._run_gen(proj, tmp, ref_rels=["剧集/EP009/制作成果/images/nope.png"])
            self.assertEqual(ctx2.exception.code, 404)

    def test_call_one_ex_tries_image_brackets_and_builds_parts(self):
        bodies = []

        def fake_post(url, data, headers):
            bodies.append(data)
            if b'name="image[]"' in data:
                return PNG
            raise images.ImageError("bad image param", 400)

        with patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
             patch.object(config, "effective_image_key", return_value="k"), \
             patch.object(config, "image_model", "img-m"), \
             patch.object(images, "_post_image", side_effect=fake_post):
            out = images._call_one_ex(
                "hello", ref_list=[(PNG, "a.png"), (PNG, "b.png")],
            )
        self.assertEqual(out, PNG)
        self.assertEqual(len(bodies), 2)
        self.assertEqual(bodies[0].count(b'name="image"; filename='), 2)
        self.assertIn(b'name="image[]"; filename=', bodies[1])
        self.assertIn(b'1_a.png', bodies[1])

        bodies.clear()
        with patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
             patch.object(config, "effective_image_key", return_value="k"), \
             patch.object(config, "image_model", "img-m"), \
             patch.object(images, "_post_image", side_effect=images.ImageError("bad", 400)):
            with self.assertRaises(images.MultiRefUnsupportedError):
                images._call_one_ex("hi", ref_list=[(PNG, "a.png"), (PNG, "b.png")])

    def test_t2i_only_model_gives_actionable_chinese_error(self):
        with patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
             patch.object(config, "effective_image_key", return_value="k"), \
             patch.object(config, "image_model", "sensenova-u1.6-lite"), \
             patch.object(images, "_post_image",
                          side_effect=images.ImageError("图片接口返回 400：invalid arguments", 400)):
            with self.assertRaises(images.ImageError) as ctx:
                images._call_one_ex("hi", ref_bytes=PNG, ref_name="a.png")
            self.assertIn("sensenova-u1.6-lite", str(ctx.exception))
            self.assertIn("不支持参考图垫图改图", str(ctx.exception))
            self.assertIn("纯文生图", str(ctx.exception))
            self.assertNotIn("invalid arguments（", str(ctx.exception))


if __name__ == "__main__":
    unittest.main()
