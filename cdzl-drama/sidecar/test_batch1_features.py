"""批次 1 新增能力测试：审查 REV 回修、usage 采集与分位数、图片批量出图/交付/zip 与工作流填图。"""

from __future__ import annotations

import io
import json
import pathlib
import tempfile
import time
import unittest
import zipfile
from unittest.mock import PropertyMock, patch

from cdzl_drama import config as cfg_mod
from cdzl_drama import gate_fix, images, llm, review_loop, usage_stats
from cdzl_drama.config import config
from cdzl_drama.project import META_FILE, Project
from cdzl_drama.server import Handler
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

# 与既有测试相同的 owner header（base64url 的测试 owner）
import base64

HEADER = base64.urlsafe_b64encode(b"batch1-test-owner").decode("ascii").rstrip("=")
PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def make_project(root: pathlib.Path) -> Project:
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "批次1演示", "format": {"episode_count": 1}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / META_FILE).write_text(
            json.dumps(
                {"id": "demo", "title": "批次1演示", "brief": {}, "episodes": {"EP001": {}}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        proj = Project.load("demo")
        proj.ep_dir("EP001").mkdir(parents=True, exist_ok=True)
        return proj


REVIEW_MD = """# 审查报告

结论：REVISE
范围：EP001 剧本与分镜

## Blocker · REV-001 · 首帧角色发色不一致
- 位置：分镜 SHOT-EP001-003 首帧提示词
- 证据：前镜为银发，本镜写成了黑发
- 影响：跳戏
- 修改要求：把发色统一改回银白色短发
- 规则：continuity

## Major · REV-002 · 配乐区间超界
- 位置：视频提示词 MOTION-EP001-004 附近
- 修改要求：把配乐区间收敛到真实镜头内

## Minor · REV-003 · 某处氛围不够紧
- 位置：一段说不清归属的描写
- 修改要求：收紧节奏
"""


class ReviewLoopTest(unittest.TestCase):
    def test_parse_route_and_extra_blockers(self):
        p = review_loop.parse(REVIEW_MD)
        self.assertEqual(p["conclusion"], "REVISE")
        self.assertEqual(p["counts"], {"blocker": 1, "major": 1, "minor": 1, "note": 0})
        routes = [review_loop.route(it)["stage"] for it in p["items"]]
        self.assertEqual(routes, ["storyboard", "video-prompts", None])

        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                proj.write_doc(BY_ID["review"], "EP001", REVIEW_MD)
                s = review_loop.summary(proj, "EP001")
                self.assertTrue(s["exists"])
                self.assertEqual(s["total"], 3)
                self.assertNotIn("review", [c["id"] for c in s["candidate_stages"]])
                unrouted = next(g for g in s["by_stage"] if g["stage"] is None)
                self.assertEqual(unrouted["count"], 1)
                sb = next(g for g in s["by_stage"] if g["stage"] == "storyboard")
                self.assertTrue(sb["extra_blockers"])
                self.assertIn("发色", sb["extra_blockers"][0]["fix"] + sb["extra_blockers"][0]["message"])

    def test_gate_fix_extra_blockers_overrides_passed_gate(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                stage = BY_ID["write"]
                proj.write_doc(stage, "EP001", "原始剧本正文，已经过门禁。")
                calls = []

                class FakeSkill:
                    def body(self):
                        return "规范"

                    def digest(self):
                        return "d" * 12

                real_write = proj.write_doc

                with patch("cdzl_drama.project.load_skill_for", return_value=FakeSkill()), \
                     patch.object(proj, "gate", return_value={"ok": True, "reasons": [], "issues": []}), \
                     patch.object(gate_fix, "build_fix_messages", return_value=[{"role": "user", "content": "fix"}]), \
                     patch.object(gate_fix, "_ask", side_effect=lambda *a: calls.append(1) or "修改后的剧本正文"):

                    # 不带 extra_blockers：门禁已过直接 already 早退，不调模型
                    r0 = gate_fix.fix(proj, stage, "EP001")
                    self.assertTrue(r0.get("already"))
                    self.assertEqual(calls, [])

                    # 带 extra_blockers：必须实际改写并写入新内容
                    with patch.object(proj, "write_doc", wraps=real_write) as w:
                        r1 = gate_fix.fix(
                            proj, stage, "EP001",
                            extra_blockers=[{"id": "REV-9", "message": "改", "fix": "把开头改得更抓人"}],
                        )
                    self.assertTrue(r1["ok"])
                    self.assertFalse(r1["already"])
                    self.assertEqual(calls, [1])
                    self.assertIn("修改后的剧本正文", proj.read_doc(stage, "EP001"))


class FakeSSEResp:
    def __init__(self, chunks):
        self.data = "".join(chunks).encode("utf-8")

    def read1(self, n):
        out, self.data = self.data[:n], self.data[n:]
        return out

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class UsageAndLLMTest(unittest.TestCase):
    def test_stream_parses_usage_and_fallback_on_400(self):
        sse_chunks = [
            'data: {"choices":[{"delta":{"content":"你好"},"finish_reason":null}]}\n\n',
            'data: {"choices":[{"delta":{"content":"世界"},"finish_reason":"stop"}]}\n\n',
            'data: {"choices":[],"usage":{"prompt_tokens":1200,"completion_tokens":345,"total_tokens":1545}}\n\n',
            "data: [DONE]\n\n",
        ]
        with patch.object(llm, "_post", return_value=FakeSSEResp(sse_chunks)) as post_mock, \
             patch.object(config, "llm_base_url", "http://llm.local/v1"), \
             patch.object(config, "llm_model", "m1"):
            text = list(llm.stream([{"role": "user", "content": "hi"}]))
            self.assertEqual("".join(text), "你好世界")
            self.assertEqual(llm.usage()["completion_tokens"], 345)
            self.assertEqual(llm.usage()["prompt_tokens"], 1200)
            self.assertEqual(llm.finish_reason(), "stop")
            self.assertTrue(post_mock.call_args.kwargs.get("with_usage_opt"))

        # 网关不认 stream_options 报 400 → 自动降级不带 stream_options 重发
        calls = []

        def fake_post(messages, stream, stage=None, tag="", with_usage_opt=False):
            calls.append(with_usage_opt)
            if with_usage_opt:
                raise llm.LLMError('模型接口 400：{"error":{"message":"Extra inputs are not permitted","type":"extra_forbidden","param":"stream_options"}}')
            return FakeSSEResp(sse_chunks[:2] + ["data: [DONE]\n\n"])

        with patch.object(llm, "_post", side_effect=fake_post), \
             patch.object(config, "llm_base_url", "http://llm.local/v1"):
            text = list(llm.stream([{"role": "user", "content": "hi"}]))
            self.assertEqual("".join(text), "你好世界")
            self.assertEqual(calls, [True, False])
            self.assertEqual(llm.usage(), {})

    def test_usage_stats_percentiles_and_preflight_hook(self):
        fake_steps = [
            {"stage": "storyboard", "status": "passed", "duration_ms": 60000, "usage": {"completion_tokens": 1000, "prompt_tokens": 5000}},
            {"stage": "storyboard", "status": "passed", "duration_ms": 120000, "usage": {"completion_tokens": 2000, "prompt_tokens": 6000}},
            {"stage": "storyboard", "status": "passed", "duration_ms": 180000, "usage": {"completion_tokens": 3000, "prompt_tokens": 7000}},
            {"stage": "storyboard", "status": "error", "duration_ms": 90000, "finish_reason": "length", "error": "截断"},
        ]
        with patch("cdzl_drama.pipeline.load_state", return_value={"episodes": {"EP001": {"steps": fake_steps}}}):
            u = usage_stats.summary(object(), "EP001")
            row = u["per_stage"][0]
            self.assertEqual(row["p50_completion_tokens"], 2000)
            self.assertEqual(row["p90_completion_tokens"], 2800)
            self.assertEqual(row["p50_duration_ms"], 105000)
            self.assertEqual(row["truncations"], 1)
            self.assertAlmostEqual(row["truncation_rate"], 0.25)
            self.assertEqual(row["pass_rate"], 1.0)  # 通过率只算有门禁结论的 passed/failed
            self.assertTrue(u["has_token_usage"])
            self.assertEqual(usage_stats.p90_output_tokens(object(), "storyboard"), 2800)


class ImageBatchAndExportTest(unittest.TestCase):
    def test_count1_batch_delivery_zip_and_workflow_inject(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                ep = "EP001"
                proj.write_doc(
                    BY_ID["image-prompts"], ep,
                    "## IMG-EP001-01 · 女主定妆\n### 可复制提示词\n> silver hair girl, white background\n",
                )
                proj.write_doc(
                    BY_ID["storyboard"], ep,
                    "## SHOT-EP001-001 · 开场\n- 时长：5s\n### 首帧提示词\n> silver hair girl standing in rain\n",
                )
                proj.write_doc(
                    BY_ID["video-prompts"], ep,
                    "## MOTION-EP001-01 · 镜头1运动\n- 分镜：SHOT-EP001-001\n- 时长：5s\n- 生成方式：图生视频\n"
                    "### 可复制提示词\n> camera slowly pushes in\n",
                )
                (proj.path / "模板.json").write_text(
                    json.dumps({"10": {"class_type": "LoadImage", "inputs": {"image": "old.png"}}}),
                    encoding="utf-8",
                )

                orig_model = config.image_model
                with patch.object(config, "image_model", "test-image-model"), \
                     patch.object(config, "image_size", "1024x1024"), \
                     patch.object(config, "effective_image_base", return_value="http://img.local/v1"), \
                     patch.object(config, "effective_image_key", return_value="sk-test"), \
                     patch.object(images, "_call_one", return_value=PNG_BYTES):

                    try:
                        # 1) count=1 只出 1 张候选
                        g1 = images.generate(proj, ep, "image-prompts", "girl portrait", "IMG-EP001-01", count=1)
                        self.assertEqual(len(g1["candidates"]), 1)

                        # 2) 后台批量出未绑定条目：共 2 个条目，全部成功
                        b = images.start_batch(proj, ep, None, count=1)
                        self.assertEqual(b["total"], 2)
                        for _ in range(60):
                            st = images.batch_status(proj)
                            if st["status"] != "running":
                                break
                            time.sleep(0.05)
                        st = images.batch_status(proj)
                        self.assertEqual(st["status"], "done", st)
                        self.assertTrue(all(r["ok"] for r in st["results"]))

                        # 未自动写正式图库、未自动绑定
                        d0 = images.delivery(proj, ep)
                        self.assertEqual(d0["shot_first"]["bound"], 0)
                        self.assertEqual(len(d0["items"]), 2)

                        # 3) 挑一张保存 → 自动绑定 → delivery 覆盖数变化 → zip 打包可解压
                        target = next(r for r in st["results"] if r["key"].startswith("SHOT-"))
                        images.confirm(proj, ep, target["gen_id"], 0, entry_id=target["key"])
                        d1 = images.delivery(proj, ep)
                        self.assertEqual(d1["shot_first"]["bound"], 1)
                        self.assertEqual(d1["shot_first"]["unbound"], 0)

                        z = images.pack_saved_zip(proj, ep)
                        self.assertTrue((proj.path / z["rel"]).is_file())
                        with zipfile.ZipFile(str(proj.path / z["rel"])) as zf:
                            self.assertEqual(len(zf.namelist()), 1)

                        # 4) 导出工作流：绑定图写入 LoadImage 节点
                        h = Handler.__new__(Handler)
                        res = h._export_one(proj, ep, {"render_workflows": True})
                        self.assertEqual(res["image_injected_workflows"], 1)
                        # MOTION 工作流自动带入对应 SHOT 的绑定首帧图
                        wf_files = sorted((proj.path / "导出" / ep).glob("video-*.json"))
                        found = False
                        for wf_file in wf_files:
                            data = json.loads(wf_file.read_text(encoding="utf-8"))
                            if data.get("_cdzl", {}).get("entry") == "MOTION-EP001-01":
                                self.assertTrue(str(data["10"]["inputs"]["image"]).startswith("images/"))
                                self.assertNotEqual(data["10"]["inputs"]["image"], "old.png")
                                found = True
                        self.assertTrue(found)
                    finally:
                        config.image_model = orig_model


if __name__ == "__main__":
    unittest.main()
