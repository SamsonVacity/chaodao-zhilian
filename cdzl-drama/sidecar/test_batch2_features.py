"""批次 2 测试：云端质量升级（开关/原文检查/4 信号/同一门禁/回退快照）、备用渠道降级、
只读问答、技能 digest 换版提醒、图片 seed/edits/风格与图片变更影响复核、music-tags 入 refs。
"""

from __future__ import annotations

import base64
import io
import json
import pathlib
import tempfile
import unittest
import urllib.error
from unittest.mock import patch

from cdzl_drama import cloud_upgrade, gate_fix, images, impact, llm, pipeline, qa
from cdzl_drama.config import config
from cdzl_drama.project import META_FILE, Project, official_parse_failed
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace

HEADER = base64.urlsafe_b64encode(b"batch2-test-owner").decode("ascii").rstrip("=")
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
            json.dumps({"title": "批次2演示", "format": {"episode_count": 1}}, ensure_ascii=False),
            encoding="utf-8",
        )
        (folder / META_FILE).write_text(
            json.dumps(
                {"id": "demo", "title": "批次2演示", "brief": {}, "episodes": {"EP001": {}}, "comfy": {}},
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        proj = Project.load("demo")
        proj.ep_dir("EP001").mkdir(parents=True, exist_ok=True)
        return proj


def fake_gate_ok(proj, stage, ep, ok=True, reasons=None, issues=None, official=None):
    rec = proj.meta["episodes"].setdefault(ep, {}).setdefault(stage.id, {})
    rec["status"] = "passed" if ok else "draft"
    rec["gate"] = {"ok": ok, "reasons": reasons or [], "issues": issues or [], "at": pipeline._now()}
    proj.save()
    return {
        "ok": ok, "reasons": reasons or [], "issues": issues or [], "warnings": [],
        "blocked_by": [], "missing": [],
        "official": official or {"available": True, "code": 0 if ok else 1, "errors": 0, "partial": True},
    }


def fake_stream_factory(calls: list, plan):
    """plan(call_index, override) -> (text, finish_reason)"""
    def _gen(messages, stage=None, tag="", override=None):
        idx = len(calls)
        calls.append({"override": dict(override) if override else None, "max_tokens": (override or {}).get("max_tokens") or config.max_tokens_for(stage),
                      "model": (override or {}).get("model") or config.model_for(stage)})
        text, fr = plan(idx, override)
        llm._set_finish_reason(fr)
        llm._record_usage({"prompt_tokens": 100, "completion_tokens": len(text), "total_tokens": 100 + len(text)})
        for i in range(0, len(text), 40):
            yield text[i : i + 40]
    return _gen


class CloudUpgradeAndPrivacyTest(unittest.TestCase):
    def test_default_off_and_privacy_blocks_verbatim_source(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            # 构造原著索引与原文文件（章节正文行长度 > 60 字）
            orig_para = ("林晚站在废弃厂房的铁皮屋顶下，雨水顺着生锈的横梁滴进她的衣领，她攥紧那张被揉皱的化验单，" * 3)
            sa = proj.path / "项目开发" / "source-analysis"
            (sa).mkdir(parents=True, exist_ok=True)
            (proj.path / "输入").mkdir(parents=True, exist_ok=True)
            (proj.path / "输入" / "novel.txt").write_text("第一章 雨夜\n" + orig_para + "\n", encoding="utf-8")
            (sa / "_index.json").write_text(
                json.dumps({"source": {"artifact": "novel.txt"}, "chapters": [{"sequence": 1}]}, ensure_ascii=False),
                encoding="utf-8",
            )
            self.assertFalse(cloud_upgrade.settings_summary()["allow"], "默认允许云端增强必须为关")

            clean_msgs = [{"role": "user", "content": "请根据分集大纲写一版剧本：女主在雨夜发现真相并决定反击。"}]
            self.assertTrue(cloud_upgrade.privacy_check(proj, clean_msgs)["ok"])
            dirty_msgs = [{"role": "user", "content": "参考这段：" + orig_para[10:130]}]
            chk = cloud_upgrade.privacy_check(proj, dirty_msgs)
            self.assertFalse(chk["ok"], "夹带原著原文连续段落必须被拦截")
            self.assertIn("原著原文", chk["reason"])

            # gate_fix 显式云端但开关未开：直接拒绝且不发模型请求
            with patch.object(config, "cloud_allow", False), \
                 patch.object(llm, "stream", side_effect=AssertionError("不该发模型请求")):
                with self.assertRaises(gate_fix.GateFixError):
                    gate_fix.fix(proj, BY_ID["develop"], "EP001", use_cloud=True)

            # 开了开关但夹带原文：同样拦截
            proj.write_doc(BY_ID["develop"], "EP001", "# 大纲\n\n原内容。" * 50)
            with patch.object(config, "cloud_allow", True), \
                 patch.object(cloud_upgrade, "_original_windows", return_value=[cloud_upgrade._norm(orig_para)[:60]]), \
                 patch.object(llm, "complete", side_effect=AssertionError("不该调云端")):
                # gate_fix 带原文的 before 文档
                proj.write_doc(BY_ID["develop"], "EP001", "# 大纲\n\n" + orig_para + "\n" + "情节补充。" * 80)
                with self.assertRaises(gate_fix.GateFixError) as cm:
                    gate_fix.fix(proj, BY_ID["develop"], "EP001", use_cloud=True)
                self.assertIn("原著原文", str(cm.exception))

    def test_manual_cloud_requires_allow_in_pipeline(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            calls = []
            with patch.object(config, "cloud_allow", False), \
                 patch.object(llm, "stream", side_effect=fake_stream_factory(calls, lambda i, o: ("x", "stop"))):
                evs = list(pipeline.run(proj, "EP001", mode="step", stage_id="analyze", use_cloud=True))
            self.assertEqual(calls, [], "开关未开时任何云端重跑都不允许发请求")
            errs = [p for e, p in evs if e == "step_error"]
            self.assertTrue(errs and "允许云端增强" in errs[0]["message"])

    def test_length_boost_then_ask_offer_and_no_half_write(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            stage = BY_ID["analyze"]
            proj.write_doc(stage, "EP001", "# 原著分析\n\n" + "原有合格正文内容。" * 40)
            calls = []
            half = "# 截断的半截稿\n\n只写到一半"

            def plan(idx, ov):
                return (half, "length")

            with patch.object(config, "cloud_allow", True), \
                 patch.object(config, "cloud_mode", "ask"), \
                 patch.object(config, "cloud_model", "cloud-strong-model"), \
                 patch.object(config, "llm_max_tokens_cap", 0), \
                 patch.object(config, "llm_stage_max_tokens", {"analyze": 2000}), \
                 patch.object(llm, "stream", side_effect=fake_stream_factory(calls, plan)), \
                 patch.object(proj, "gate", return_value=fake_gate_ok(proj, stage, "EP001", ok=False)):
                evs = list(pipeline.run(proj, "EP001", mode="step", stage_id="analyze"))

            # 首次 2000 → 调大到 3000 仍截断，共 2 次本地调用，0 次云端调用
            self.assertEqual(len(calls), 2)
            self.assertEqual(calls[0]["max_tokens"], 2000)
            self.assertEqual(calls[1]["max_tokens"], 3000)
            self.assertFalse(any((c["override"] or {}).get("channel_label") == "cloud" for c in calls), "ask 模式下未经确认不得发云端请求")
            done_ev = [p for e, p in evs if e == "pipeline_done"][-1]
            self.assertIn("upgrade", done_ev)
            self.assertEqual(done_ev["upgrade"]["signal"], cloud_upgrade.SIGNAL_LENGTH)
            self.assertIn("cloud-strong-model", done_ev["upgrade"]["model"])
            self.assertGreater(done_ev["upgrade"]["est_output_tokens"], 0)
            self.assertEqual(proj.read_doc(stage, "EP001"), "# 原著分析\n\n" + "原有合格正文内容。" * 40, "半截稿绝不覆盖原稿")

    def test_length_signal_auto_cloud_same_gate_and_rollback_snapshot(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            stage = BY_ID["analyze"]
            old_text = "# 原著分析\n\n" + "原本地版本内容。" * 50
            proj.write_doc(stage, "EP001", old_text)
            new_cloud = "# 云端完整稿\n\n" + "云端重写后的完整分析正文。" * 50
            calls = []

            def plan(idx, ov):
                if ov and ov.get("channel_label") == "cloud":
                    return (new_cloud, "stop")
                return ("# 本地截断", "length")

            gate_calls = []

            def fake_g(*a, **kw):
                gate_calls.append(1)
                return fake_gate_ok(proj, stage, "EP001", ok=True)

            with patch.object(config, "cloud_allow", True), \
                 patch.object(config, "cloud_mode", "auto"), \
                 patch.object(config, "cloud_model", "cloud-strong"), \
                 patch.object(config, "llm_max_tokens_cap", 0), \
                 patch.object(config, "llm_stage_max_tokens", {"analyze": 2000}), \
                 patch.object(llm, "stream", side_effect=fake_stream_factory(calls, plan)), \
                 patch.object(Project, "gate", side_effect=fake_g), \
                 patch.object(pipeline, "after_stage_pass", return_value=None):
                evs = list(pipeline.run(proj, "EP001", mode="step", stage_id="analyze"))

            cloud_calls = [c for c in calls if c["override"] and c["override"].get("channel_label") == "cloud"]
            self.assertEqual(len(cloud_calls), 1, "自动模式触发硬信号后只重跑当前这一步")
            self.assertEqual(cloud_calls[0]["model"], "cloud-strong")
            self.assertEqual(proj.read_doc(stage, "EP001"), new_cloud)
            self.assertTrue(gate_calls, "云端产出必须过同一套 proj.gate")

            sd = [p for e, p in evs if e == "step_done"][-1]
            self.assertTrue(sd["used_cloud"])
            self.assertEqual(sd["upgrade_reason"], cloud_upgrade.SIGNAL_LENGTH)
            self.assertEqual(sd["model_used"], "cloud-strong")
            rv = sd["rollback_version_id"]
            self.assertTrue(rv, "必须返回回退快照 id")
            # 一键回退（走版本恢复接口）后内容与本地原稿一致
            proj.restore_version(stage, "EP001", rv)
            self.assertEqual(proj.read_doc(stage, "EP001"), old_text)

    def test_gate_fix_two_rounds_fail_offer_and_cloud_success(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            stage = BY_ID["review"]
            before = "# 审查报告\n\n结论：REVISE\n" + "需要修改的问题描述行。\n" * 30
            proj.write_doc(stage, "EP001", before)
            cloud_text = "# 审查报告\n\n结论：APPROVE\n" + "修复后的合规审查内容。\n" * 30
            calls = []

            def plan(idx, ov):
                if ov:
                    return cloud_text, "stop"
                return ("# 审查报告\n\n仍不合规版本。\n" + f"第{idx}版\n" * 40), "stop"

            with patch.object(config, "cloud_allow", True), \
                 patch.object(config, "cloud_mode", "ask"), \
                 patch.object(config, "cloud_model", "cloud-fix-model"), \
                 patch.object(config, "llm_max_tokens_cap", 32768), \
                 patch.object(llm, "complete", side_effect=lambda m, stage=None, tag="", override=None: "".join(
                     fake_stream_factory(calls, plan)(m, stage=stage, tag=tag, override=override)
                 )), \
                 patch.object(Project, "gate", side_effect=lambda s, e, **kw: fake_gate_ok(
                     proj, s, e, ok=bool(s.id == "review" and calls and calls[-1]["override"] is not None),
                     reasons=[] if (calls and calls[-1]["override"] is not None) else ["结构仍不合格"],
                 )), \
                 patch.object(pipeline, "after_stage_pass", return_value=None):
                # ask 模式：2 轮本地后返回 offer，不自动调云端
                res1 = gate_fix.fix(proj, stage, "EP001")
                self.assertFalse(res1["ok"])
                self.assertFalse(res1["used_cloud"])
                self.assertEqual(res1["upgrade"]["signal"], cloud_upgrade.SIGNAL_GATE_ROUNDS)
                local_n = len([c for c in calls if not c["override"]])
                self.assertEqual(local_n, 2)

                # 用户确认 use_cloud=True：云端修复过同一门禁并给回退快照
                res2 = gate_fix.fix(proj, stage, "EP001", use_cloud=True, upgrade_reason=cloud_upgrade.SIGNAL_GATE_ROUNDS)
                self.assertTrue(res2["ok"], res2.get("reasons"))
                self.assertTrue(res2["used_cloud"])
                self.assertEqual(res2["model_used"], "cloud-fix-model")
                self.assertEqual(proj.read_doc(stage, "EP001").strip(), cloud_text.strip())
                self.assertTrue(res2["rollback_version_id"])


class FakeHTTPResp:
    def __init__(self, chunks):
        self._buf = b"".join(chunks)
        self._pos = 0

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False

    def read1(self, n=-1):
        if self._pos >= len(self._buf):
            return b""
        end = min(len(self._buf), self._pos + (n if n > 0 else len(self._buf)))
        out = self._buf[self._pos:end]
        self._pos = end
        return out

    def read(self, n=-1):
        return self.read1(n)


class TransportFailoverTest(unittest.TestCase):
    def test_timeout_or_5xx_fails_over_but_4xx_does_not(self):
        sse = b'data: {"choices":[{"delta":{"content":"OK"},"finish_reason":"stop"}]}\n\ndata: [DONE]\n\n'
        with patch.object(config, "llm_base_url", "http://primary.local/v1"), \
             patch.object(config, "llm_model", "main-model"), \
             patch.object(config, "llm_api_key", "k"), \
             patch.object(config, "llm_backup_base_url", "http://backup.local/v1"), \
             patch.object(config, "llm_backup_api_key", "bk"), \
             patch.object(config, "llm_backup_model", "backup-model"), \
             patch.object(config, "llm_failover", True), \
             patch.object(config, "llm_provider", "openai"):

            with patch.object(llm.urllib.request, "urlopen") as uo:
                uo.side_effect = [urllib.error.URLError("timed out"), FakeHTTPResp([sse])]
                out = "".join(llm.stream([{"role": "user", "content": "hi"}]))
                self.assertEqual(out, "OK")
                self.assertEqual(llm.channel_info()["channel"], "backup")
                self.assertEqual(uo.call_count, 2)
                self.assertIn("backup.local", uo.call_args_list[1][0][0].full_url)

            with patch.object(llm.urllib.request, "urlopen") as uo:
                err_400 = urllib.error.HTTPError("http://x", 400, "Bad Request", {}, io.BytesIO(b'{"error":"bad"}'))
                uo.side_effect = err_400
                with self.assertRaises(llm.LLMError):
                    list(llm.stream([{"role": "user", "content": "hi"}]))
                self.assertEqual(uo.call_count, 1, "4xx 内容/参数问题不得自动切备用渠道")

            with patch.object(llm.urllib.request, "urlopen") as uo:
                err_503 = urllib.error.HTTPError("http://x", 503, "Service Unavailable", {}, io.BytesIO(b"busy"))
                uo.side_effect = [err_503, FakeHTTPResp([sse])]
                out = "".join(llm.stream([{"role": "user", "content": "hi"}]))
                self.assertEqual(out, "OK")
                self.assertEqual(llm.channel_info()["channel"], "backup")

    def test_cloud_override_never_falls_back_to_local_backup(self):
        with patch.object(config, "llm_base_url", "http://primary.local/v1"), \
             patch.object(config, "llm_backup_base_url", "http://backup.local/v1"), \
             patch.object(config, "llm_failover", True), \
             patch.object(llm.urllib.request, "urlopen") as uo:
            uo.side_effect = urllib.error.HTTPError("http://x", 503, "Down", {}, io.BytesIO(b"down"))
            with self.assertRaises(llm.LLMError):
                list(llm.stream([{"role": "user", "content": "hi"}], override={"base_url": "https://cloud.example/v1", "model": "c1"}))
            self.assertEqual(uo.call_count, 1, "云端 override 失败不能静默回落到本地备用渠道")


class SkillDigestAndQaTest(unittest.TestCase):
    def test_skill_digest_stale_remind_only_and_qa_four_sections(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            ep = "EP001"
            # 造剧本通过状态（带当前技能指纹）以观察下游依赖
            from cdzl_drama.skills import load
            sk = load(BY_ID["write"].skill)
            cur_d = sk.digest() if sk else "abc123"
            proj.write_doc(BY_ID["write"], ep, "# 剧本\n\n场景一：测试内容。" * 30)
            proj.meta["episodes"][ep]["write"] = {
                "status": "passed", "own_hash": impact.sha_text(proj.read_doc(BY_ID["write"], ep)),
                "input_hashes": {}, "skill_digest": cur_d,
            }
            proj.save()
            ev = impact.evaluate(proj, ep)
            self.assertEqual(ev["skill_stale"], [], "指纹一致时不能报技能换版")

            # 手动写入一个不同的通过时指纹 → 标 skill_changed，但不进 stale
            proj.meta["episodes"][ep]["write"]["skill_digest"] = "000000000000"
            proj.save()
            ev2 = impact.evaluate(proj, ep)
            self.assertIn("write", ev2["skill_stale"])
            self.assertNotIn("write", ev2["stale"], "技能换版绝不能自动塞进重跑列表")

            # 删掉 skill_digest（老项目记录）→ 不追溯标脏
            del proj.meta["episodes"][ep]["write"]["skill_digest"]
            proj.save()
            self.assertNotIn("write", impact.evaluate(proj, ep)["skill_stale"])

            # QA 四个固定问答
            qa_res = qa.overview(proj, ep, "storyboard")
            self.assertTrue({"locked", "fed", "impact", "last_diff"}.issubset(qa_res.keys()))
            self.assertFalse(qa_res["locked"]["can_run"])
            self.assertTrue("前置" in qa_res["locked"]["summary"] or "依赖" in qa_res["locked"]["summary"] or "质量检查" in qa_res["locked"]["summary"])
            self.assertTrue(qa_res["fed"]["skill"])
            self.assertIn("refs", qa_res["fed"])
            down_ids = [d["id"] for d in qa_res["impact"]["downstream"]]
            self.assertIn("video-prompts", down_ids)

            # 写两版文档制造快照后验证 diff 统计
            proj.write_doc(BY_ID["develop"], ep, "# 大纲\n\n第一行内容。\n第二行旧内容。\n" * 10)
            proj.write_doc(BY_ID["develop"], ep, "# 大纲\n\n第一行内容。\n第二行改成了新的内容。\n" * 10)
            qa_res2 = qa.overview(proj, ep, "develop")
            ld = qa_res2["last_diff"]
            self.assertTrue(ld["available"])
            self.assertTrue(ld["changed"])
            self.assertGreater(ld["added_lines"] + ld["deleted_lines"], 0)
            self.assertTrue(ld["samples"])

    def test_official_parse_failed_detection(self):
        self.assertTrue(official_parse_failed(True, {"code": 1, "out": "Traceback (most recent call last): ...", "errors": []}, type("P", (), {"issues": []})()))
        self.assertFalse(official_parse_failed(True, {"code": 1, "out": "ERROR doc x", "errors": [{"doc": "a", "message": "x"}]}, type("P", (), {"issues": [1]})()))

    def test_music_tags_ref_present_within_budget(self):
        # 配乐标签已归入全剧 music 阶段专属技能 short-drama-music；
        # video-prompts 只写 MOTION/GROUP，保留 format-spec 与 feed-gate 且预算内选齐。
        s = BY_ID["video-prompts"]
        self.assertNotIn("music-tags.md", s.refs)
        from cdzl_drama.skills import load
        sk = load(s.skill)
        picked, dropped = sk.pick_references_with_report(budget=s.refs_budget, prefer=s.refs)
        names = [n for n, _ in picked]
        self.assertIn("format-spec.md", names)
        self.assertIn("feed-gate.md", names)
        self.assertNotIn("music-tags.md", names)

        ms = BY_ID["music"]
        self.assertIn("music-tags.md", ms.refs)
        msk = load(ms.skill)
        self.assertEqual(msk.name, "short-drama-music")
        mpicked, mdropped = msk.pick_references_with_report(budget=ms.refs_budget, prefer=ms.refs)
        mnames = [n for n, _ in mpicked]
        self.assertIn("music-tags.md", mnames)
        self.assertNotIn("music-tags.md", mdropped)


class ImageSeedAndEditsTest(unittest.TestCase):
    def test_seed_style_ref_edits_and_binding_impact(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(pathlib.Path(tmp), HEADER):
            proj = make_project(pathlib.Path(tmp))
            ep = "EP001"
            proj.write_doc(BY_ID["storyboard"], ep, "## SHOT-EP001-001 · 开场\n### 首帧提示词\n> girl\n")
            ex_calls = []
            with patch.object(config, "image_model", "img-m"), \
                 patch.object(config, "image_style_suffix", "cinematic film look"), \
                 patch.object(config, "effective_image_base", return_value="http://img/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images, "_call_one_ex", side_effect=lambda p, tag="", seed=None, ref_bytes=None, ref_name="": (
                     ex_calls.append({"p": p, "seed": seed, "has_ref": ref_bytes is not None}) or PNG_BYTES
                 )):
                # 第一次：纯文生图带 seed 100，出 2 张 → seed 100, 101
                g1 = images.generate(proj, ep, "storyboard", "silver hair girl", "SHOT-EP001-001#first", count=2, seed=100)
                seeds = [c["seed"] for c in g1["candidates"]]
                self.assertEqual(sorted(seeds), [100, 101])
                self.assertTrue(all("cinematic film look" in c["p"] for c in ex_calls))
                # 保存第 0 张并绑定到 SHOT 首帧
                images.confirm(proj, ep, g1["gen_id"], 0, "SHOT-EP001-001#first", "storyboard")

            # 确认保存后绑定里带 seed
            bmap = images.bindings_map(proj, ep)
            recs = [v for v in bmap.values() if v.get("base_id") == "SHOT-EP001-001"]
            self.assertTrue(recs)
            self.assertEqual(recs[0]["seed"], 100)

            # 用已保存图作为参考底图走 /images/edits（传 ref_rel 给 _call_one_ex）
            saved_rel = recs[0]["rel"]
            ex_calls.clear()
            with patch.object(config, "image_model", "img-m"), \
                 patch.object(config, "effective_image_base", return_value="http://img/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images, "_call_one_ex", side_effect=lambda p, tag="", seed=None, ref_bytes=None, ref_name="": (
                     ex_calls.append({"ref": ref_bytes is not None, "ref_name": ref_name, "seed": seed}) or PNG_BYTES
                 )):
                g2 = images.generate(proj, ep, "storyboard", "same character in rain", "SHOT-EP001-002#first",
                                     count=1, seed=200, ref_rel=saved_rel)
                self.assertTrue(ex_calls[0]["ref"])
                self.assertEqual(ex_calls[0]["seed"], 200)
                self.assertEqual(g2["ref_rel"], saved_rel)

            # _call_one_ex multipart 报文包含 model/prompt/image/seed 字段
            fake_resp = FakeHTTPResp([b'{"data":[{"b64_json":"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="}]}'])
            # 直接给 base64 PNG 更稳
            import base64 as _b64
            b64png = _b64.b64encode(PNG_BYTES).decode("ascii")
            fake_resp = FakeHTTPResp([json.dumps({"data": [{"b64_json": b64png}]}).encode("utf-8")])
            with patch.object(config, "effective_image_base", return_value="http://img/v1"), \
                 patch.object(config, "effective_image_key", return_value="k"), \
                 patch.object(images.urllib.request, "urlopen", return_value=fake_resp) as uo:
                out_bytes = images._call_one_ex("character sheet", seed=42, ref_bytes=PNG_BYTES, ref_name="hero.png")
                self.assertEqual(out_bytes, PNG_BYTES)
                req = uo.call_args[0][0]
                self.assertTrue(req.full_url.endswith("/images/edits"))
                self.assertIn("multipart/form-data; boundary=", req.headers.get("Content-type", req.headers.get("Content-Type", "")))
                self.assertIn(b'name="image"; filename="hero.png"', req.data)
                self.assertIn(b'name="seed"', req.data)

            # 图片变更影响传播：门禁通过时的 image_baseline 与换绑后指纹对比
            base_d = images.bound_image_digest(proj, ep, "storyboard")
            self.assertTrue(base_d)
            proj.meta["episodes"][ep]["storyboard"] = {
                "status": "passed", "own_hash": impact.sha_text(proj.read_doc(BY_ID["storyboard"], ep)),
                "input_hashes": {}, "image_baseline": dict(base_d),
            }
            proj.save()
            self.assertNotIn("storyboard", impact.evaluate(proj, ep)["image_changed"])
            # 换绑到另一张已保存图
            pool = images.list_saved(proj, ep)["images"]
            other_rel = pool[-1]["rel"] if len(pool) > 1 else None
            if other_rel and other_rel != saved_rel:
                images.bind_saved(proj, ep, "SHOT-EP001-001#first", other_rel)
            else:
                # 改元信息模拟图片替换（直接改 baseline 里记录的 rel 后缀模拟换绑）
                pass
            # 直接改文件内容（换图同 rel 或改大小）也会改变指纹
            pimg = proj.path / saved_rel
            pimg.write_bytes(PNG_BYTES + b"extra")
            # 若基线已存 st_size，修改字节数后指纹必变（除非换绑已变）
            ev = impact.evaluate(proj, ep)
            self.assertIn("storyboard", ev["image_changed"])
            self.assertNotIn("storyboard", ev["stale"], "图片变更只提醒复核，不自动标文本需重跑")


class SettingsPartialUpdateTest(unittest.TestCase):
    def test_stage_settings_cloud_keys_partial_update(self):
        saved = {k: getattr(config, k) for k in (
            "cloud_allow", "llm_failover", "cloud_api_key", "llm_backup_api_key",
            "llm_stage_models", "runtime_file",
        )}
        with tempfile.TemporaryDirectory() as td:
            try:
                config.runtime_file = pathlib.Path(td) / "runtime.json"
                config.llm_stage_models = {"storyboard": "local-x"}
                config.set_stage_settings(models={"storyboard": "local-x"}, max_tokens={}, cloud_allow=True)
                # 第二次只改备用渠道与密钥：不清空用户已配的阶段模型
                desc = config.set_stage_settings(
                    models=None, max_tokens=None,
                    llm_failover=False, cloud_api_key="ck-test-1", llm_backup_api_key="bk-test-1",
                )
                self.assertTrue(desc["cloud_allow"])
                self.assertFalse(desc["llm_failover"])
                self.assertEqual(config.cloud_api_key, "ck-test-1")
                self.assertEqual(config.llm_backup_api_key, "bk-test-1")
                self.assertEqual(config.llm_stage_models.get("storyboard"), "local-x")
                # describe 不回显密钥明文
                self.assertNotIn("ck-test-1", json.dumps(desc, ensure_ascii=False))
            finally:
                for k, v in saved.items():
                    setattr(config, k, v)


if __name__ == "__main__":
    unittest.main()
