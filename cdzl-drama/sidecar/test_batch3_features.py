"""批次 3 测试：本地优先/质量优先路由预设、Preflight 额度/覆盖率/通过率修正、
4 产物契约 manifest 与引用完整性检查、批量集数队列（失败跳过并汇总）、
成本质量周报与开工台/交付台汇总。
"""

from __future__ import annotations

import base64
import json
import datetime
import pathlib
import tempfile
import unittest
import zipfile
from types import SimpleNamespace
from unittest.mock import PropertyMock, patch

from cdzl_drama import contract, cost_report, delivery, images, pipeline, preflight, routing
from cdzl_drama.config import config
from cdzl_drama.project import META_FILE, DramaToolError, Project
from cdzl_drama.server import Handler
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = base64.urlsafe_b64encode(b"batch3-test-owner").decode("ascii").rstrip("=")
PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15\xc4\x89\x00\x00\x00\nIDATx\x9cc\x00\x01"
    b"\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
)


def make_project(root: pathlib.Path, ep_count: int = 2) -> Project:
    eps = {f"EP{i:03d}": {} for i in range(1, ep_count + 1)}
    with bind_workspace(root, HEADER) as ws:
        folder = ws.projects / "demo"
        folder.mkdir(parents=True, exist_ok=True)
        (folder / "short-drama.json").write_text(
            json.dumps({"title": "批次3演示", "format": {"episode_count": ep_count, "target_seconds": 60}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / META_FILE).write_text(
            json.dumps(
                {"id": "demo", "title": "批次3演示", "brief": {"episode_count": ep_count}, "episodes": eps, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        proj = Project.load("demo")
        for ep in eps:
            proj.ep_dir(ep).mkdir(parents=True, exist_ok=True)
        return proj


def put_saved_image(proj: Project, ep: str, name: str = "shot1.png") -> str:
    d = proj.path / "剧集" / ep / "制作成果" / "images"
    d.mkdir(parents=True, exist_ok=True)
    (d / name).write_bytes(PNG_BYTES)
    return f"剧集/{ep}/制作成果/images/{name}"


class RoutingPresetTest(unittest.TestCase):
    def setUp(self):
        self._tmp = tempfile.TemporaryDirectory()
        self._orig_rt_file = config.runtime_file
        config.runtime_file = pathlib.Path(self._tmp.name) / "runtime.json"
        self._orig_models = dict(config.llm_stage_models or {})
        self._orig_max = dict(config.llm_stage_max_tokens or {})
        self._orig_cloud_allow = config.cloud_allow

    def tearDown(self):
        config.llm_stage_models = self._orig_models
        config.llm_stage_max_tokens = self._orig_max
        config.cloud_allow = self._orig_cloud_allow
        config.runtime_file = self._orig_rt_file
        self._tmp.cleanup()

    def test_local_first_default_keeps_core_follow_global(self):
        res = routing.preview_or_apply(
            {"preset": "local-first", "small_model": "local-7b", "mid_model": "local-35b"},
            available_models=["local-7b", "local-35b"],
        )
        self.assertFalse(res["applied"])
        self.assertEqual(res["overrides"]["extract"], "local-7b")
        self.assertEqual(res["overrides"]["translate"], "local-7b")
        for sid in ("analyze", "breakdown", "assets", "image-prompts", "review"):
            self.assertEqual(res["overrides"][sid], "local-35b")
        for sid in ("develop", "write", "director", "storyboard", "video-prompts"):
            self.assertNotIn(sid, res["overrides"])
        self.assertFalse(res["warnings"])

    def test_local_first_cloud_core_and_quality_first(self):
        res = routing.build_plan({
            "preset": "local-first", "small_model": "s", "mid_model": "m",
            "strong_model": "cloud-pro", "core_mode": "cloud",
        })
        for sid in ("develop", "write", "director", "storyboard", "video-prompts"):
            self.assertEqual(res["overrides"][sid], "cloud-pro")
        self.assertEqual(res["cloud_model_suggestion"], "cloud-pro")

        q = routing.build_plan({"preset": "quality-first", "small_model": "s", "strong_model": "cloud-pro"})
        for sid in ("develop", "write", "assets", "image-prompts", "director", "storyboard", "video-prompts", "review"):
            self.assertEqual(q["overrides"][sid], "cloud-pro")
        self.assertEqual(q["overrides"]["extract"], "s")

    def test_apply_replaces_models_preserves_max_tokens_and_cloud_guard(self):
        config.llm_stage_max_tokens = {"write": 32768}
        config.cloud_allow = False
        avail = ["local-7b", "local-35b", "cloud-pro", "local-70b"]
        res = routing.preview_or_apply(
            {
                "preset": "local-first", "apply": True,
                "small_model": "local-7b", "mid_model": "local-35b",
                "strong_model": "local-70b", "core_local_model": "local-70b",
            },
            available_models=avail,
        )
        self.assertTrue(res["applied"])
        self.assertEqual(config.llm_stage_models.get("write"), "local-70b")
        self.assertEqual(config.llm_stage_models.get("translate"), "local-7b")
        self.assertEqual(config.llm_stage_max_tokens.get("write"), 32768)
        self.assertFalse(config.cloud_allow, "套用本地路由绝不能偷偷打开云端增强总开关")
        # translate 已进入可配置阶段表
        table = config.stage_table()
        self.assertIn("translate", table)
        self.assertEqual(table["translate"]["model"], "local-7b")

    def test_apply_missing_model_or_gateway_miss(self):
        with self.assertRaises(ValueError):
            routing.preview_or_apply({"preset": "local-first", "small_model": "", "apply": True}, available_models=["x"])
        prev = routing.preview_or_apply({"preset": "local-first", "small_model": "", "apply": False}, available_models=["x"])
        self.assertTrue(prev["errors"])
        miss = routing.preview_or_apply(
            {"preset": "local-first", "small_model": "ghost-small", "mid_model": "ghost-mid", "core_local_model": "ghost-core"},
            available_models=["other-model"],
        )
        self.assertTrue(any("ghost-small" in w for w in miss["warnings"]))
        self.assertFalse(miss["gateway_checked"] is False)


class PreflightExtraTest(unittest.TestCase):
    def _base_kwargs(self):
        return {"body": {"stages": ["write"], "mode": "step", "probe_fn": None}}

    def test_quota_states_do_not_false_block(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                pf = lambda: {"ok": True, "models": [config.llm_model]}
                with patch("cdzl_drama.pipeline.plan", return_value=["develop"]), patch.object(type(config), "llm_configured", new_callable=PropertyMock, return_value=True):
                    r_unk = preflight.check(proj, "EP001", {"stages": ["develop"], "_quota_fn": lambda n: {"status": "unknown", "message": "HTTP 401 不支持"}}, probe_fn=pf)
                    self.assertEqual(r_unk["warnings"], [])
                    self.assertTrue(any("401" in x for x in r_unk["notices"]))

                    r_unl = preflight.check(proj, "EP001", {"stages": ["develop"], "_quota_fn": lambda n: {"status": "unlimited", "message": "不限额"}}, probe_fn=pf)
                    self.assertEqual(r_unl["blockers"], [])

                    r_low = preflight.check(proj, "EP001", {"stages": ["develop"], "_quota_fn": lambda n: {"status": "low", "message": "余量偏少"}}, probe_fn=pf)
                    self.assertIn("budget_low", [w["code"] for w in r_low["warnings"]])

                    r_out = preflight.check(proj, "EP001", {"stages": ["develop"], "_quota_fn": lambda n: {"status": "exhausted", "message": "额度耗尽"}}, probe_fn=pf)
                    self.assertFalse(r_out["ok"])
                    self.assertIn("budget_exhausted", [b["code"] for b in r_out["blockers"]])

    def test_quota_http_401_maps_to_unknown(self):
        import urllib.error

        orig_key = config.llm_api_key
        orig_url = config.llm_base_url
        config.llm_base_url = "http://127.0.0.1:39999/v1"
        config.llm_api_key = "sk-test-quota"
        preflight._quota_cache.clear()
        try:
            with patch("urllib.request.urlopen", side_effect=urllib.error.HTTPError("u", 401, "Unauthorized", {}, None)):
                q = preflight._query_quota(1000)
            self.assertEqual(q["status"], "unknown")
        finally:
            config.llm_api_key = orig_key
            config.llm_base_url = orig_url
            preflight._quota_cache.clear()

    def test_first_pass_rate_adjusts_estimate(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=3)
                data = {"episodes": {}}
                for ep, first_ok in (("EP001", False), ("EP002", False), ("EP003", True)):
                    steps = [{"stage": "write", "status": "failed", "gate_ok": False, "at": "2026-12-10 10:00:00"}]
                    if first_ok:
                        steps[0] = {"stage": "write", "status": "passed", "gate_ok": True, "at": "2026-12-10 10:00:00"}
                    steps.append({"stage": "write", "status": "passed", "gate_ok": True, "at": "2026-12-10 10:05:00"})
                    data["episodes"][ep] = {"steps": steps}
                with patch("cdzl_drama.pipeline.load_state", return_value=data):
                    rates, samples = preflight._first_pass_rates(proj)
                    with patch("cdzl_drama.pipeline.plan", return_value=["write"]), \
                         patch("cdzl_drama.preflight._duration_history", return_value={}):
                        r = preflight.check(
                            proj, "EP001", {"stages": ["write"]},
                            probe_fn=lambda: {"ok": True, "models": [config.llm_model]},
                        )
                self.assertEqual(rates["write"], 0.3333)
                self.assertEqual(samples["write"], 3)
                self.assertTrue(r["estimate"]["pass_rate_adjusted"])
                row = [x for x in r["estimate"]["per_stage"] if x["stage"] == "write"][0]
                self.assertGreater(row["attempt_factor"], 1.0)
                self.assertAlmostEqual(row["first_pass_rate"], 0.3333, places=4)
                self.assertGreater(row["est_ms"], row["base_est_ms"])

    def test_coverage_warnings(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=2)
                ms = {
                    "present": True, "matches_plan": True, "episode_count": 1, "planned_count": 2,
                    "episode_ids": ["EP001"], "problems": [],
                }
                with patch("cdzl_drama.pipeline.plan", return_value=["write"]), \
                     patch("cdzl_drama.episode_map.status", return_value=ms), \
                     patch("cdzl_drama.scan.scan_source", return_value={"state": "ready"}), \
                     patch("cdzl_drama.scan.estimate_source_range", return_value={"reached": False, "done": 5, "low": 30, "high": 45, "episodes": 2, "target_seconds": 60}):
                    r = preflight.check(
                        proj, "EP002", {"episodes": ["EP002"], "stages": ["develop", "write"], "_quota_fn": lambda n: {"status": "unlimited"}},
                        probe_fn=lambda: {"ok": True, "models": [config.llm_model]},
                    )
                codes = [w["code"] for w in r["warnings"]]
                self.assertIn("source_coverage_low", codes)
                self.assertIn("episode_map_missing_ep", codes)


class ContractTest(unittest.TestCase):
    def _fill_docs(self, proj: Project):
        ep = "EP001"
        proj.write_doc(BY_ID["image-prompts"], ep,
                       "## IMG-CHAR-01 · 女主\n- 角色：林晚\n### 可复制提示词\n> girl portrait, cinematic\n")
        proj.write_doc(BY_ID["storyboard"], ep,
                       "## SHOT-EP001-01 · 开场\n- 时长：4\n- 图片提示词项：IMG-CHAR-01、IMG-GHOST-99\n"
                       "- 输入参考图：REF-1（顺序：1）· refs/missing.png《参考》（说明）；PLAN-2（顺序：2）· IMG-NOPE《缺》（说明）\n"
                       "### 首帧提示词\n> close up girl\n\n"
                       "## SHOT-EP001-02 · 推进\n- 时长：4\n- 图片提示词项：IMG-CHAR-01\n### 首帧提示词\n> medium shot\n")
        proj.write_doc(BY_ID["video-prompts"], ep,
                       "## MOTION-EP001-01 · 运镜1\n- 分镜：SHOT-EP001-01\n- 时长：6\n- 生成方式：图生视频\n### 可复制提示词\n> pan left\n\n"
                       "## MOTION-EP001-02 · 运镜2\n- 分镜：SHOT-NOT-EXIST\n- 时长：4\n- 生成方式：图生视频\n### 可复制提示词\n> dolly in\n\n"
                       "## MUSIC-EP001-01 · 主题曲《开局》\n- 区间：SHOT-EP001-01 至 SHOT-EP001-09\n- 剧情作用：主题曲\n"
                       "### 可复制提示词\n> cinematic orchestral, 120 bpm, instrumental\n")

    def test_manifest_and_cross_item_check_levels(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                self._fill_docs(proj)
                rel = put_saved_image(proj, "EP001")
                images.bind_saved(proj, "EP001", "SHOT-EP001-01#first", rel)

                rep = contract.report(proj, "EP001", rebuild=True)
                self.assertFalse(rep["ok"])
                bcodes = {b["code"] for b in rep["blockers"]}
                wcodes = {w["code"] for w in rep["warnings"]}
                self.assertIn("CT-MOTION-DUR", bcodes)
                self.assertIn("CT-MOTION-SHOT", bcodes)
                for wc in ("CT-SHOT-IMG", "CT-SHOT-PLAN", "CT-MUSIC-SHOT", "CT-FIRST-FRAME"):
                    self.assertIn(wc, wcodes)
                self.assertAlmostEqual(rep["first_frame_coverage"], 0.5)

                cdir = proj.path / ".cdzl-contract"
                for sid in contract.CONTRACT_STAGES:
                    self.assertTrue((cdir / f"{sid}.json").is_file(), sid)
                sb_m = json.loads((cdir / "storyboard.json").read_text(encoding="utf-8"))
                s1 = [x for x in sb_m["items"] if x["id"] == "SHOT-EP001-01"][0]
                self.assertTrue(s1["bound_images"].get("first"))
                vp_m = json.loads((cdir / "video-prompts.json").read_text(encoding="utf-8"))
                m1 = [x for x in vp_m["items"] if x["id"] == "MOTION-EP001-01"][0]
                self.assertEqual(m1["source_shot"], "SHOT-EP001-01")
                self.assertTrue(m1["bound_images"].get("source_first"))
                mus = [x for x in vp_m["items"] if x["type"] == "MUSIC"]
                self.assertEqual(len(mus), 1)
                self.assertEqual(mus[0]["music_kind"], "主题曲")

    def test_gate_ok_writes_manifest_and_pack_attaches_it(self):
        from cdzl_drama import lint

        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                self._fill_docs(proj)
                fake_official = {"ok": True, "code": 0, "errors": [], "warnings": [], "raw": "", "out": "", "missing": [], "partial": True}
                empty_lint = lint.LintResult()
                with patch.object(proj, "official_gate", return_value=fake_official), \
                     patch("cdzl_drama.project.lint.lint", return_value=empty_lint), \
                     patch.object(proj, "_structural_checks", return_value=[]):
                    g = proj.gate(BY_ID["image-prompts"], "EP001")
                self.assertTrue(g["ok"])
                self.assertTrue((proj.path / ".cdzl-contract" / "image-prompts.json").is_file())

                h = Handler.__new__(Handler)
                pack = h._pack(proj, "EP001")
                self.assertIn("manifest", pack)
                self.assertIn("storyboard", pack["manifest"]["files"])
                self.assertIn("contract_check", pack)
                self.assertFalse(pack["contract_check"]["ok"])  # MOTION 时长不一致
                self.assertEqual(pack["counts"]["music"], 1)
                self.assertEqual(len(pack["videos"]), 2)

    def test_export_all_zip_contains_manifest(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=1)
                self._fill_docs(proj)
                h = Handler.__new__(Handler)
                h._json = lambda payload, code=200: payload
                res = h._export(proj, "EP001", {"all_episodes": True, "zip": True, "render_workflows": False})
                self.assertTrue(res["ok"])
                self.assertTrue(res.get("zip_rel"))
                zpath = proj.path / res["zip_rel"]
                self.assertTrue(zpath.is_file())
                with zipfile.ZipFile(zpath) as zf:
                    names = zf.namelist()
                    self.assertIn("EP001/prompt-pack.json", names)
                    self.assertIn("EP001/contract-manifest.json", names)
                    self.assertIn("delivery-summary.json", names)


class CostReportTest(unittest.TestCase):
    def test_weekly_episode_and_baseline(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=2)
                steps_ep1 = [
                    {"stage": "write", "status": "failed", "gate_ok": False, "at": (__import__("datetime").datetime.now() - __import__("datetime").timedelta(days=2)).strftime("%Y-%m-%d 10:00:00"),
                     "usage": {"prompt_tokens": 1000, "completion_tokens": 500}},
                    {"stage": "write", "status": "passed", "gate_ok": True, "at": (__import__("datetime").datetime.now() - __import__("datetime").timedelta(days=2)).strftime("%Y-%m-%d 10:05:00"),
                     "usage": {"prompt_tokens": 1000, "completion_tokens": 500}},
                    {"stage": "video-prompts", "status": "passed", "gate_ok": True, "at": "2026-12-15 10:00:00",
                     "finish_reason": "length", "used_cloud": True,
                     "usage": {"prompt_tokens": 200000, "completion_tokens": 100000}},
                ]
                steps_ep2 = [
                    {"stage": "write", "status": "passed", "gate_ok": True, "at": "2026-12-15 11:00:00",
                     "usage": {"prompt_tokens": 2000, "completion_tokens": 1000}},
                ]
                with patch("cdzl_drama.pipeline.load_state", return_value={"episodes": {
                    "EP001": {"steps": steps_ep1}, "EP002": {"steps": steps_ep2},
                }}):
                    proj.record_manual_edit("write", "EP001")
                    r0 = cost_report.report(proj)
                    self.assertIsNone(r0["summary"]["est_cost"])
                    self.assertFalse(r0["baseline"]["ready"])
                    self.assertTrue(r0["baseline"]["provisional"])

                    config.cloud_price_in, config.cloud_price_out = 2.0, 8.0
                    try:
                        r = cost_report.report(proj)
                    finally:
                        config.cloud_price_in, config.cloud_price_out = 0.0, 0.0
                # 只有云端那条 200000/100000 tokens 计费：0.2*2 + 0.1*8 = 1.2 元
                self.assertAlmostEqual(r["summary"]["est_cost"], 1.2, places=4)
                self.assertEqual(len(r["weeks"]), 2)
                ep1_row = [e for e in r["episodes"] if e["ep"] == "EP001"][0]
                self.assertEqual(ep1_row["manual_edits"], 1)
                self.assertEqual(ep1_row["first_attempts"], 2)
                self.assertEqual(ep1_row["first_pass_rate"], 0.5)
                self.assertEqual(ep1_row["truncations"], 1)


class DeliveryAndBatchTest(unittest.TestCase):
    def test_delivery_report_and_all_images_zip(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=2)
                rel1 = put_saved_image(proj, "EP001", "a.png")
                images.bind_saved(proj, "EP001", "SHOT-EP001-01#first", rel1)
                d = delivery.report(proj)
                self.assertEqual(d["totals"]["episodes"], 2)
                self.assertEqual(d["totals"]["saved_images"], 1)
                self.assertEqual(len(d["episodes"]), 2)
                e1 = d["episodes"][0]
                self.assertEqual(e1["required_total"], len(d["required_stage_ids"]))
                self.assertFalse(e1["all_required_passed"])
                self.assertTrue(e1["next_stage"])

                z = delivery.pack_all_images_zip(proj)
                self.assertTrue(z["ok"])
                self.assertGreaterEqual(z["count"], 1)
                with zipfile.ZipFile(proj.path / z["rel"]) as zf:
                    self.assertIn("images-manifest.json", zf.namelist())

                proj_empty = Project.load("demo")
                for p in (proj_empty.path / "剧集").rglob("*.png"):
                    p.unlink()
                with self.assertRaises(images.ImageError) as cm:
                    delivery.pack_all_images_zip(proj_empty)
                self.assertEqual(cm.exception.code, 400)

    def test_batch_queue_skips_failed_and_summarizes(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=4)
                pid = proj.meta["id"]
                ran_eps = []

                def fake_run_episode(p, ep, mode="auto", instruction="", include_optional=False, use_cloud=False):
                    ran_eps.append(ep)
                    assert use_cloud is False, "批量队列不能强开 use_cloud"
                    yield ("step_start", {"ep": ep, "stage": "write"})
                    if ep == "EP002":
                        yield ("pipeline_done", {"status": "blocked", "reason": "上游没过门禁", "ran": [], "passed": 0})
                    else:
                        yield ("pipeline_done", {"status": "done", "reason": "本集必需阶段全部通过", "ran": ["write"], "passed": 8})

                with patch.object(pipeline, "_run_episode", side_effect=fake_run_episode):
                    events = list(pipeline.run(proj, "EP001", batch_episodes=["EP003", "EP001", "EP002"]))
                # 去重保序输入是 [EP003, EP001, EP002]
                self.assertEqual(ran_eps, ["EP003", "EP001", "EP002"])
                pls = [pl for ev, pl in events if ev == "pipeline_done" and pl.get("scope") == "batch"]
                self.assertEqual(len(pls), 1)
                final = pls[0]
                self.assertEqual(final["scope"], "batch")
                self.assertEqual(final["status"], "partial")
                self.assertEqual(final["succeeded"], 2)
                self.assertEqual(final["failed"], 1)
                self.assertIn("EP002", final["reason"])
                bdone = [pl for ev, pl in events if ev == "batch_episode_done"]
                self.assertEqual(len(bdone), 3)

                saved = pipeline.load_state(proj).get("batch_queue")
                self.assertIsNotNone(saved)
                self.assertFalse(saved["running"])
                self.assertEqual(saved["status"], "partial")
                self.assertFalse(pipeline.busy(pid, "EP001"))

    def test_batch_queue_stop_interrupts_remaining(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp), ep_count=3)
                pid = proj.meta["id"]

                def fake_run_episode(p, ep, **kw):
                    pipeline.stop(pid, ep)
                    yield ("pipeline_done", {"status": "stopped", "reason": "已停止", "ran": [], "passed": 0})

                with patch.object(pipeline, "_run_episode", side_effect=fake_run_episode):
                    events = list(pipeline.run_batch(proj, ["EP001", "EP002", "EP003"]))
                final = [pl for ev, pl in events if ev == "pipeline_done" and pl.get("scope") == "batch"][0]
                self.assertEqual(final["status"], "stopped")
                self.assertEqual(final["unrun"], 2)
                self.assertFalse(pipeline.busy(pid, "EP001"))

    def test_manual_edit_log_capped_and_counted(self):
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(pathlib.Path(tmp), HEADER):
                proj = make_project(pathlib.Path(tmp))
                proj.record_manual_edit("write", "EP001")
                proj.record_manual_edit("write", "EP001")
                rec = proj.meta["episodes"]["EP001"]["write"]
                self.assertEqual(rec["manual_edits"], 2)
                self.assertEqual(len(proj.meta["manual_edit_log"]), 2)


class HttpRoutesBatch3Test(unittest.TestCase):
    """真实起临时端口 ThreadingHTTPServer 打 HTTP 请求，验证 server.py 路由切分与 SSE。"""

    def setUp(self):
        import threading
        from http.server import ThreadingHTTPServer

        self.tmp = tempfile.TemporaryDirectory()
        root = pathlib.Path(self.tmp.name)
        self.proj = make_project(root, ep_count=2)
        self.service_key = "k" * 40
        self._orig_ws_base = Handler.workspace_base
        self._orig_ws_key = Handler.workspace_service_key
        Handler.workspace_base = root
        Handler.workspace_service_key = self.service_key

        self._orig_rt = config.runtime_file
        config.runtime_file = root / "runtime-test.json"
        self._cfg_snap = {
            k: (dict(v) if isinstance(v, dict) else v)
            for k, v in config.__dict__.items()
            if k in (
                "llm_stage_models", "llm_stage_max_tokens", "cloud_allow", "cloud_mode",
                "cloud_model", "cloud_price_in", "cloud_price_out", "image_model",
                "image_size", "image_base_url", "image_seed", "image_style_suffix",
                "llm_failover", "llm_backup_base_url", "llm_backup_model",
            )
        }

        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.httpd.server_address[1]
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        Handler.workspace_base = self._orig_ws_base
        Handler.workspace_service_key = self._orig_ws_key
        config.runtime_file = self._orig_rt
        for k, v in self._cfg_snap.items():
            setattr(config, k, v)
        self.tmp.cleanup()

    def req(self, method, path, body=None):
        import http.client
        conn = http.client.HTTPConnection("127.0.0.1", self.port, timeout=15)
        headers = {"X-CDZL-Service-Key": self.service_key, "X-CDZL-Owner": HEADER}
        payload = None
        if body is not None:
            payload = json.dumps(body).encode("utf-8")
            headers["Content-Type"] = "application/json"
        conn.request(method, path, body=payload, headers=headers)
        resp = conn.getresponse()
        data = resp.read()
        ct = resp.getheader("Content-Type") or ""
        conn.close()
        if "application/json" in ct:
            return resp.status, json.loads(data.decode("utf-8"))
        return resp.status, data.decode("utf-8", "replace")

    def test_http_routes_and_exports_and_batch_sse(self):
        ep = "EP001"
        self.proj.write_doc(BY_ID["image-prompts"], ep, "## IMG-CHAR-01 · 女主\n### 可复制提示词\n> girl\n")
        st, rep = self.req("GET", f"/api/projects/demo/contract-check?ep={ep}")
        self.assertEqual(st, 200, rep)
        self.assertIn("manifests", rep)
        self.assertEqual(rep["manifests"]["image-prompts"]["items"], 1)

        st, cr = self.req("GET", "/api/projects/demo/cost-report")
        self.assertEqual(st, 200)
        self.assertIn("weeks", cr)
        self.assertIn("baseline", cr)

        st, dl = self.req("GET", "/api/projects/demo/delivery-report")
        self.assertEqual(st, 200)
        self.assertEqual(dl["totals"]["episodes"], 2)

        st, rp = self.req("POST", "/api/llm/route-presets", {"preset": "local-first", "small_model": "s1", "apply": False})
        self.assertEqual(st, 200)
        self.assertEqual(rp["overrides"]["translate"], "s1")
        st, err = self.req("POST", "/api/llm/route-presets", {"preset": "local-first", "small_model": "", "apply": True})
        self.assertEqual(st, 400)

        st, put = self.req("PUT", "/api/llm/stages", {
            "stage_models": {"translate": "tiny-local"}, "stage_max_tokens": None,
            "cloud_price_in": 3, "cloud_price_out": 9,
        })
        self.assertEqual(st, 200, put)
        self.assertEqual(config.llm_stage_models.get("translate"), "tiny-local")
        self.assertEqual(config.cloud_price_in, 3.0)
        self.assertEqual(config.cloud_price_out, 9.0)

        st, z400 = self.req("POST", "/api/projects/demo/images/pack-zip", {"all_episodes": True})
        self.assertEqual(st, 400)  # 还没有图片
        rel1 = put_saved_image(self.proj, "EP001")
        images.bind_saved(self.proj, "EP001", "SHOT-EP001-01#first", rel1)
        st, zok = self.req("POST", "/api/projects/demo/images/pack-zip", {"all_episodes": True})
        self.assertEqual(st, 200, zok)
        self.assertTrue((self.proj.path / zok["rel"]).is_file())

        st, ex = self.req("POST", "/api/projects/demo/export", {"all_episodes": True, "zip": True, "render_workflows": False})
        self.assertEqual(st, 200, ex)
        self.assertTrue(ex.get("zip_rel"))
        self.assertTrue((self.proj.path / ex["zip_rel"]).is_file())

        st, ct = self.req("POST", "/api/projects/demo/comfy/template", {"workflow": {"10": {"class_type": "KSampler", "inputs": {}}}})
        self.assertEqual(st, 200, ct)
        self.assertTrue((self.proj.path / "模板.json").is_file())
        st, cm = self.req("POST", "/api/projects/demo/comfy/mapping", {"mapping": {"prompt": "10.inputs.text"}})
        self.assertEqual(st, 200)
        self.assertEqual(cm["mapping"]["prompt"], "10.inputs.text")

        def fake_run_episode(p, episode, **kw):
            yield ("pipeline_done", {"status": "done", "reason": "ok", "ep": episode, "ran": ["write"], "passed": 8})

        with patch.object(pipeline, "_run_episode", side_effect=fake_run_episode):
            st, sse = self.req("POST", "/api/projects/demo/pipeline/run?ep=EP001", {
                "mode": "auto", "batch_episodes": ["ep001", "EP002", "EP002"],
            })
        self.assertEqual(st, 200, sse)
        self.assertIn("event: batch_queue_start", sse)
        self.assertIn('"scope": "batch"', sse)
        with bind_workspace(pathlib.Path(self.tmp.name), HEADER):
            bq = pipeline.load_state(self.proj).get("batch_queue")
        self.assertEqual(bq["queue"], ["EP001", "EP002"])  # 大写归一 + 去重保序
        self.assertEqual(bq["status"], "done")


if __name__ == "__main__":
    unittest.main()
