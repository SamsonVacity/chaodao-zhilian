"""图片产出本地目录（服务器磁盘 / NAS 目录）设置与自动落盘测试（不联网，临时目录放 D 盘）。"""

import json
import pathlib
import tempfile
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from cdzl_drama import images

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


def _make_proj(root: pathlib.Path):
    pdir = root / "proj-001"
    pdir.mkdir(parents=True, exist_ok=True)
    return SimpleNamespace(
        path=pdir,
        meta={"id": "proj-001", "title": "测试短剧"},
        episodes=lambda: ["EP001"],
    )


class ImageLocalDirTest(unittest.TestCase):
    def setUp(self):
        pathlib.Path("D:/Sources/.test_tmp").mkdir(parents=True, exist_ok=True)
        self.tmp = tempfile.TemporaryDirectory(dir="D:/Sources/.test_tmp")
        self.root = pathlib.Path(self.tmp.name)
        self.proj = _make_proj(self.root)
        self.local_dir = self.root / "user-local-images"

    def tearDown(self):
        self.tmp.cleanup()

    def _seed_candidate(self, gen_id="20261225-120000-ab12"):
        cdir = self.proj.path / images.CAND_ROOT / gen_id
        cdir.mkdir(parents=True, exist_ok=True)
        (cdir / "0.png").write_bytes(PNG)
        meta = {
            "gen_id": gen_id, "stage": "image-prompts", "ep": "EP001",
            "entry_id": "IMG-ROLE", "prompt": "中文提示词", "seed": None,
            "items": [{"index": 0, "ok": True, "rel": f"{images.CAND_ROOT}/{gen_id}/0.png", "seed": None}],
        }
        (cdir / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
        return gen_id

    def test_relative_and_system_dir_rejected_and_clear(self):
        with self.assertRaises(images.ImageError):
            images.set_local_dir_settings(self.proj, "relative/path")
        with self.assertRaises(images.ImageError):
            images.set_local_dir_settings(self.proj, "/etc")
        with self.assertRaises(images.ImageError):
            images.set_local_dir_settings(self.proj, "/proc/kcore")

        ok = images.set_local_dir_settings(self.proj, str(self.local_dir))
        st = ok["local_storage"]
        self.assertEqual(st["local_dir"], str(self.local_dir.resolve()))
        self.assertTrue(st["exists"])
        self.assertTrue(st["writable"])
        self.assertTrue(st["mirror_candidates"])
        self.assertTrue(st["mirror_confirmed"])

        cleared = images.set_local_dir_settings(self.proj, "")["local_storage"]
        self.assertEqual(cleared["local_dir"], "")

    def test_confirm_copies_to_local_dir_and_respects_switch(self):
        images.set_local_dir_settings(self.proj, str(self.local_dir))
        gid = self._seed_candidate()
        r1 = images.confirm(self.proj, "EP001", gid, 0, entry_id="IMG-ROLE", stage="image-prompts")
        self.assertTrue(r1["local_copy"], r1)
        lc = pathlib.Path(r1["local_copy"])
        self.assertTrue(lc.is_file())
        self.assertEqual(lc.read_bytes(), PNG)
        self.assertIn(str(self.local_dir.resolve()), str(lc))
        self.assertIn("已确认", str(lc))
        self.assertEqual(r1["image"]["local_copy"], str(lc))

        # saved.json 索引里也带着 local_copy
        saved = images.list_saved(self.proj, "EP001")["images"]
        self.assertEqual(saved[0].get("local_copy"), str(lc))

        # 关掉「已确认图自动写入」后不再复制新副本
        images.set_local_dir_settings(self.proj, None, mirror_confirmed=False)
        gid2 = self._seed_candidate("20261225-120099-ab99")
        r2 = images.confirm(self.proj, "EP001", gid2, 0, entry_id="IMG-OTHER")
        self.assertEqual(r2["local_copy"], "")

        # delivery 返回 local_storage 摘要
        with patch.object(images, "all_image_items", return_value={}), patch.object(images, "batch_status", return_value={}):
            d = images.delivery(self.proj, "EP001")
        self.assertIn("local_storage", d)
        self.assertFalse(d["local_storage"]["mirror_confirmed"])

    def test_mirror_failure_does_not_block_confirm(self):
        images.set_local_dir_settings(self.proj, str(self.local_dir))
        gid = self._seed_candidate("20261225-120199-ab98")
        # copy2 第一次用于复制到正式图库，让它成功；第二次（镜像到本地目录）模拟磁盘拒绝
        orig = images.shutil.copy2
        calls = {"n": 0}
        def side_effect(a, b):
            calls["n"] += 1
            if calls["n"] == 2:
                raise PermissionError("disk denied")
            return orig(a, b)
        with patch.object(images.shutil, "copy2", side_effect=side_effect):
            r = images.confirm(self.proj, "EP001", gid, 0, entry_id="IMG-ROLE")
        self.assertTrue(r["ok"])
        self.assertTrue((self.proj.path / r["image"]["rel"]).is_file())
        self.assertEqual(r["local_copy"], "")
        self.assertIn("PermissionError", r["local_copy_error"])


if __name__ == "__main__":
    unittest.main()
