"""跨集视觉设定复用与出图参考图自动匹配测试（纯本地，不联网、不出真图）。"""

import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import images, image_reuse
from cdzl_drama.config import config
from cdzl_drama.project import Project, build_prompt
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32

ASSETS_EP1 = """# 视觉设定

- 制作形态：写实短剧

## 人物 · 沈默

- 外观特征：三十岁男性，瘦削长脸，左眉有旧疤，黑色短发。

## 造型 · 沈默雨衣造型

- 外观特征：深灰色长款防雨风衣，黑色雨靴，衣领立起。

## 人物 · 顾禾

- 外观特征：二十八岁女性，窄下颌，黑色微卷发收在后颈。

## 地点 · 候船厅

- 外观特征：狭长候船厅，东墙临河横窗，旧木长椅成排。

## 道具 · 铁匣

- 外观特征：小臂长黑漆铁皮匣，黄铜搭扣，右角凹坑。
"""

PROMPTS_EP1 = """# 图片提示词

## IMG-SHEN-BASE · 沈默角色板

- 参考：无（纯文生图）
- 设定：人物「沈默」

### 可复制提示词
> A thirty-year-old lean man with a scar on his left eyebrow and short black hair, character turnaround sheet, neutral gray background, cinematic lighting.

## IMG-SHEN-RAIN · 沈默雨衣造型

- 参考：无（纯文生图）
- 设定：造型「沈默雨衣造型」

### 可复制提示词
> The same lean man wearing a dark grey long raincoat with raised collar and black rain boots, full body character sheet, neutral background.

## IMG-GU-BASE · 顾禾角色板

- 参考：无（纯文生图）
- 设定：人物「顾禾」

### 可复制提示词
> A twenty-eight-year-old woman with a narrow jawline and black slightly curly hair tied at the nape, character sheet, clean studio light.

## IMG-HALL-SCENE · 候船厅空镜

- 参考：无（纯文生图）
- 设定：地点「候船厅」

### 可复制提示词
> An empty narrow ferry waiting hall with an east window facing the river and rows of old wooden benches, wide establishing shot.

## IMG-BOX-PROP · 铁匣道具图

- 参考：无（纯文生图）
- 设定：道具「铁匣」

### 可复制提示词
> A forearm-length black lacquered iron box with a brass clasp and a dent on the right corner, prop design sheet on clean background.
"""


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")


def _save_png(proj: Project, ep: str, rel: str, entry_id: str = "") -> str:
    full = proj.path / rel
    full.parent.mkdir(parents=True, exist_ok=True)
    full.write_bytes(PNG + entry_id.encode("utf-8"))
    return rel


def make_project(ws_root: Path) -> Project:
    folder = ws_root / "demo"
    folder.mkdir(parents=True, exist_ok=True)
    (folder / "short-drama.json").write_text(
        json.dumps({"title": "测试剧", "format": {"episode_count": 3}}, ensure_ascii=False),
        encoding="utf-8",
    )
    _write_json(folder / ".cdzl-drama.json", {
        "id": "demo", "title": "测试剧", "brief": {"episode_count": "3"},
        "episodes": {"EP001": {}, "EP002": {}, "EP003": {}},
    })
    return Project(folder, json.loads((folder / ".cdzl-drama.json").read_text(encoding="utf-8")))


def confirm_fake_image(proj: Project, ep: str, entry_id: str, rel: str) -> None:
    """在 EP001 模拟一张已确认保存并绑定到 entry_id 的正式设定图（不经模型）。"""
    rec = {
        "rel": rel, "ep": ep, "stage": "image-prompts", "entry_id": entry_id,
        "prompt": "saved prompt", "gen_id": "", "index": 0, "seed": None,
        "saved_at": "2026-12-25 10:00:00", "size": (proj.path / rel).stat().st_size,
    }
    saved = images._load_saved(proj)
    saved.append(rec)
    images._write_json(proj.path / images.SAVED_INDEX, saved)
    items = images._load_bindings(proj)
    key = images._norm_key(entry_id)
    items[f"{ep}|{key}"] = {
        "key": key, "entry_id": entry_id, "base_id": images._key_parts(entry_id)[0],
        "part": images._key_parts(entry_id)[1], "ep": ep, "stage": "image-prompts",
        "rel": rel, "prompt": "saved prompt", "updated_at": "2026-12-25 10:01:00",
    }
    images._save_bindings(proj, items)


class ImageReuseTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.ctx = bind_workspace(Path(self.tmp.name), HEADER)
        self.ws = self.ctx.__enter__()
        self.proj = make_project(self.ws.projects)
        # EP001 视觉设定 + 5 张已确认设定图
        self.proj.write_doc(BY_ID["assets"], "EP001", ASSETS_EP1)
        self.proj.write_doc(BY_ID["image-prompts"], "EP001", PROMPTS_EP1)
        self.rels = {}
        for img_id, fname in [
            ("IMG-SHEN-BASE", "shen_base.png"), ("IMG-SHEN-RAIN", "shen_rain.png"),
            ("IMG-GU-BASE", "gu_base.png"), ("IMG-HALL-SCENE", "hall.png"),
            ("IMG-BOX-PROP", "box.png"),
        ]:
            rel = _save_png(self.proj, "EP001", f"剧集/EP001/制作成果/images/{fname}", img_id)
            confirm_fake_image(self.proj, "EP001", img_id, rel)
            self.rels[img_id] = rel
        # EP002 基础视觉设定（与 EP001 同名同外观，验证跨集匹配）
        self.proj.write_doc(BY_ID["assets"], "EP002", ASSETS_EP1)

    def tearDown(self):
        self.ctx.__exit__(None, None, None)
        self.tmp.cleanup()

    def test_cross_episode_bind_saved_and_project_gallery(self):
        pool_all = images.list_saved(self.proj, "")["images"]
        self.assertGreaterEqual(len(pool_all), 5)
        # 直接把 EP001 的角色板绑定到 EP002 的条目（不需要先拷进 EP002 目录）
        r = images.bind_saved(self.proj, "EP002", "IMG-EP002-REUSE", self.rels["IMG-SHEN-BASE"])
        self.assertTrue(r["ok"])
        self.assertEqual(r["binding"]["reused_from_ep"], "EP001")
        # 解绑后再绑定不存在的路径仍拒绝
        images.bind_saved(self.proj, "EP002", "IMG-EP002-REUSE", "")
        with self.assertRaises(images.ImageError) as ctx:
            images.bind_saved(self.proj, "EP002", "IMG-EP002-REUSE", "剧集/EP001/制作成果/images/missing.png")
        self.assertEqual(ctx.exception.code, 404)

    def test_reuse_entry_auto_binds_and_skips_batch(self):
        ep2_prompts = f"""# 图片提示词

## IMG-EP002-SHEN · 沈默角色沿用

- 参考：无（跨集沿用既有成图）
- 沿用图片：{self.rels['IMG-SHEN-BASE']}
- 设定：人物「沈默」

### 可复制提示词
> Reuse the confirmed character board of Shen Mo with the exact same face and short hair.

## IMG-EP002-GU · 顾禾按编号沿用

- 参考：无（跨集沿用既有成图）
- 沿用：IMG-GU-BASE

### 可复制提示词
> Reuse the confirmed character board of Gu He.
"""
        self.proj.write_doc(BY_ID["image-prompts"], "EP002", ep2_prompts)
        r = images.entries(self.proj, "EP002", "image-prompts")
        ents = {x["id"]: x for x in r["entries"]}
        self.assertEqual(ents["IMG-EP002-SHEN"]["bound"]["rel"], self.rels["IMG-SHEN-BASE"])
        self.assertTrue(ents["IMG-EP002-SHEN"]["bound"]["reuse_auto"])
        self.assertTrue(ents["IMG-EP002-SHEN"]["reused"])
        self.assertEqual(ents["IMG-EP002-GU"]["bound"]["rel"], self.rels["IMG-GU-BASE"])

        # delivery 与批量默认列表都跳过已沿用绑定的条目
        d = images.delivery(self.proj, "EP002")
        self.assertEqual(d["unbound_keys"], [])
        with self.assertRaises(images.ImageError) as ctx:
            images.start_batch(self.proj, "EP002", None, count=1)
        self.assertEqual(ctx.exception.code, 400)

        # 用户手工改绑到另一张图后，沿用自动同步不覆盖手工选择
        images.bind_saved(self.proj, "EP002", "IMG-EP002-SHEN", self.rels["IMG-HALL-SCENE"])
        image_reuse.sync_reuse_bindings(self.proj, "EP002")
        ents2 = {x["id"]: x for x in images.entries(self.proj, "EP002", "image-prompts")["entries"]}
        self.assertEqual(ents2["IMG-EP002-SHEN"]["bound"]["rel"], self.rels["IMG-HALL-SCENE"])

    def test_shot_auto_refs_dedup_person_prefers_outfit_and_keeps_scene(self):
        sb = """# 分镜

## SHOT-EP002-001 · 雨夜对峙

- 来源：EP002-SC001
- 时长：8s
- 出场设定：人物「沈默」（控制：全身）；造型「沈默雨衣造型」（控制：服装）；人物「顾禾」（控制：上半身）；地点「候船厅」（控制：背景）；道具「铁匣」（控制：手部）
- 图片提示词项：无
- 输入参考图：无（待补参考图：首帧出图后回填）

### 首帧提示词
> Shen Mo in a dark raincoat facing Gu He in the ferry hall, holding an iron box.

## SHOT-EP002-002 · 铁匣特写尾帧

- 来源：EP002-SC001
- 时长：5s
- 出场设定：道具「铁匣」

### 首帧提示词
> Close-up of the black iron box on the wooden bench.

### 尾帧提示词
> Close-up of the open iron box lid lifted slightly.
"""
        self.proj.write_doc(BY_ID["storyboard"], "EP002", sb)
        # 给 SHOT-EP002-002 先绑一张首帧，验证尾帧自动挂首帧基准
        first2 = _save_png(self.proj, "EP002", "剧集/EP002/制作成果/images/shot002_first.png", "SHOT-EP002-002")
        images.bind_saved(self.proj, "EP002", "SHOT-EP002-002#first", first2)

        r = images.entries(self.proj, "EP002", "storyboard")
        by_key = {x["key"]: x for x in r["entries"]}
        a1 = by_key["SHOT-EP002-001#first"]["auto_refs"]
        got_rels = [x["rel"] for x in a1]
        self.assertLessEqual(len(got_rels), 4)
        self.assertGreaterEqual(len(got_rels), 3)
        # 沈默只出现 1 张，且优先雨衣造型而非基础人物板
        self.assertIn(self.rels["IMG-SHEN-RAIN"], got_rels)
        self.assertNotIn(self.rels["IMG-SHEN-BASE"], got_rels)
        self.assertEqual(sum(1 for x in a1 if x["role"] == "角色"), 2)
        # 场景图保留在参考图里
        self.assertIn(self.rels["IMG-HALL-SCENE"], got_rels)
        self.assertTrue(any(x["role"] == "场景" for x in a1))

        # 尾帧自动带本镜已绑定首帧 + 铁匣道具图
        tail2 = by_key["SHOT-EP002-002#tail"]["auto_refs"]
        self.assertEqual(tail2[0]["rel"], first2)
        self.assertEqual(tail2[0]["role"], "首帧")
        self.assertTrue(any(x["rel"] == self.rels["IMG-BOX-PROP"] for x in tail2))

    def test_img_variant_auto_uses_base_board_and_respects_explicit_no_ref(self):
        ep2_imgs = """# 图片提示词

## IMG-EP002-SHEN-WET · 沈默淋雨状态图

- 参考：无（状态变体）
- 设定：人物「沈默」
- 基准图：IMG-SHEN-BASE

### 可复制提示词
> Shen Mo with rain-soaked hair and wet clothes, dripping water, character sheet.

## IMG-EP002-PURE · 纯文生图小道具

- 参考：无（纯文生图）
- 设定：道具「铁匣」

### 可复制提示词
> A small clean iron box sketch.
"""
        self.proj.write_doc(BY_ID["image-prompts"], "EP002", ep2_imgs)
        r = images.entries(self.proj, "EP002", "image-prompts")
        by_id = {x["id"]: x for x in r["entries"]}
        auto_wet = by_id["IMG-EP002-SHEN-WET"]["auto_refs"]
        self.assertTrue(auto_wet)
        self.assertEqual(auto_wet[0]["rel"], self.rels["IMG-SHEN-BASE"])
        self.assertEqual(auto_wet[0]["role"], "角色")
        # 明确写纯文生图的道具不强行挂旧道具图（这里道具在 EP001 有图，验证 explicit_no_ref 生效）
        self.assertEqual(by_id["IMG-EP002-PURE"]["auto_refs"], [])

    def test_generate_auto_ref_and_explicit_override(self):
        sb = """# 分镜

## SHOT-EP002-009 · 厅内回望

- 出场设定：人物「顾禾」；地点「候船厅」

### 首帧提示词
> Gu He looks back in the ferry hall.
"""
        self.proj.write_doc(BY_ID["storyboard"], "EP002", sb)
        seen = []

        def fake_ex(prompt, tag="", seed=None, ref_bytes=None, ref_name="ref.png", ref_list=None):
            seen.append((prompt, ref_list))
            return PNG

        with patch.object(config, "image_model", "img-m"), \
             patch.object(config, "image_size", "1024x1024"), \
             patch.object(config, "image_style_suffix", ""), \
             patch.object(config, "effective_image_base", return_value="http://gw/v1"), \
             patch.object(config, "effective_image_key", return_value="k"), \
             patch.object(images, "START_STAGGER_SEC", 0), \
             patch.object(images, "_call_one_ex", side_effect=fake_ex):
            g1 = images.generate(
                self.proj, "EP002", "storyboard", "Gu He looks back", "SHOT-EP002-009",
                count=1, auto_ref=True, entry_key="SHOT-EP002-009#first",
            )
            self.assertTrue(g1["auto_ref_used"])
            self.assertGreaterEqual(len(g1["ref_rels"]), 2)
            self.assertIn("角色外观锚点", seen[-1][0])
            self.assertIsNotNone(seen[-1][1])

            # 显式传 ref_rels 时优先用户选择，不覆盖
            g2 = images.generate(
                self.proj, "EP002", "storyboard", "Gu He looks back", "SHOT-EP002-009",
                count=1, auto_ref=True, ref_rels=[self.rels["IMG-HALL-SCENE"]], ref_roles=["场景"],
            )
            self.assertFalse(g2["auto_ref_used"])
            self.assertEqual(g2["ref_rels"], [self.rels["IMG-HALL-SCENE"]])

            # 单张参考图 + 角色分工时也写入分工说明，且不传 ref_list（保持 5 参数兼容调用）
            calls5 = []

            def fake_5(prompt, tag="", seed=None, ref_bytes=None, ref_name="ref.png"):
                calls5.append(prompt)
                return PNG

            with patch.object(images, "_call_one_ex", side_effect=fake_5):
                g3 = images.generate(
                    self.proj, "EP002", "storyboard", "Gu He looks back", "SHOT-EP002-009",
                    count=1, auto_ref=True, ref_rels=[self.rels["IMG-GU-BASE"]], ref_roles=["角色"],
                )
            self.assertIn("角色外观锚点", calls5[0])
            self.assertTrue(g3["ref_rels"])

    def test_prompt_injection_contains_cross_ep_assets_script_and_reuse_rules(self):
        from cdzl_drama.project import load_skill_for
        st = BY_ID["image-prompts"]
        self.proj.write_doc(BY_ID["write"], "EP002", "## EP002-SC001 内 · 候船厅 · 夜\n\n沈默走进候船厅，手里提着铁匣。\n")
        sk = load_skill_for(st)
        msgs, stats = build_prompt(st, sk, self.proj, "EP002", "")
        user = msgs[1]["content"]
        self.assertIn("全剧跨集视觉资产与已有设定图", user)
        self.assertIn("沈默角色板", user)
        self.assertIn(self.rels["IMG-SHEN-BASE"], user)
        self.assertIn("剧本.md（核对本集出场人物", user)
        self.assertIn("沿用图片", user)
        # 视觉设定阶段也带跨集外观档案与沿用硬规则
        st_a = BY_ID["assets"]
        m_a, _ = build_prompt(st_a, load_skill_for(st_a), self.proj, "EP002", "")
        self.assertIn("跨集视觉设定一致性硬规则", m_a[1]["content"])


if __name__ == "__main__":
    unittest.main()
