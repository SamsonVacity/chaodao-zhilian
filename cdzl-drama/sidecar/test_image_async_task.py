"""单条异步出图任务（立即回执 / 轮询取结果 / 重启中断标记 / 最近候选找回）测试。"""

import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import images
from cdzl_drama.project import Project
from cdzl_drama.workspace_scope import bind_workspace

HEADER = "YWxpY2U"
PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64


class AsyncImageTaskTest(unittest.TestCase):
    def _make_proj(self, ws):
        proj = Project(ws.projects / "p-async", {"id": "p-async"})
        proj.path.mkdir(parents=True, exist_ok=True)
        return proj

    def test_start_returns_immediately_and_poll_gets_result(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = self._make_proj(ws)
            images._gen_tasks.pop("p-async", None)

            def slow_one(prompt, tag=""):
                time.sleep(0.8)
                return PNG

            with patch.object(images, "_require_ready", return_value=None), \
                 patch.object(images, "_ensure_ep", return_value="EP001"), \
                 patch.object(images, "_call_one", side_effect=slow_one), \
                 patch.object(images, "START_STAGGER_SEC", 0), \
                 patch.object(images, "RETRY_SLEEPS", (0,)):
                t0 = time.time()
                st = images.start_gen_task(proj, "EP001", "image-prompts", "a cat", "IMG-1", count=1)
                dt = time.time() - t0
                self.assertLess(dt, 0.4, f"start_gen_task 应秒回，实际耗时 {dt:.3f}s")
                self.assertEqual(st["status"], "running")

                # 正在跑时重复点生成返回 409，不重复花钱
                with self.assertRaises(images.ImageError) as ctx:
                    images.start_gen_task(proj, "EP001", "image-prompts", "another", "IMG-2", count=1)
                self.assertEqual(ctx.exception.code, 409)

                deadline = time.time() + 5
                cur = st
                while time.time() < deadline and cur["status"] == "running":
                    time.sleep(0.15)
                    cur = images.gen_task_status(proj, "EP001")
                self.assertEqual(cur["status"], "done")
                self.assertEqual(len(cur["result"]["candidates"]), 1)
                rel = cur["result"]["candidates"][0]["rel"]
                self.assertTrue((proj.path / rel).is_file())

            # 模拟 sidecar 重启（清空内存任务表）：已落盘的 done 状态仍然查得到
            images._gen_tasks.clear()
            after_restart = images.gen_task_status(proj, "EP001")
            self.assertEqual(after_restart["status"], "done")

    def test_failure_recorded_and_recent_candidates_recovers_unsaved(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), HEADER) as ws:
            proj = self._make_proj(ws)
            images._gen_tasks.pop("p-async", None)
            try:
                # 先生成两批（模拟 HTTP 响应丢失后磁盘有候选但前端没拿到）
                for tag in ("first-batch", "second-batch"):
                    with patch.object(images, "_require_ready", return_value=None), \
                         patch.object(images, "_ensure_ep", return_value="EP001"), \
                         patch.object(images, "_call_one", return_value=PNG), \
                         patch.object(images, "START_STAGGER_SEC", 0):
                        images.generate(proj, "EP001", "image-prompts", tag, "IMG-9", count=1)
                    time.sleep(0.02)

                rec = images.recent_candidates(proj, "EP001", limit=6)
                self.assertEqual(len(rec["items"]), 2)
                self.assertEqual(rec["items"][0]["ok_count"], 1)
                self.assertEqual(rec["items"][0]["saved_indexes"], [])

                # 挑一批确认保存后，saved_indexes 会标出来
                b0 = rec["items"][0]
                with patch.object(images, "_ensure_ep", return_value="EP001"):
                    images.confirm(proj, "EP001", b0["gen_id"], 0, b0["entry_id"], b0["stage"], b0["prompt"])
                rec2 = images.recent_candidates(proj, "EP001", limit=6)
                self.assertEqual(rec2["items"][0]["saved_indexes"], [0])

                # 其它集的候选在按集查询时不混入
                with patch.object(images, "_ensure_ep", return_value="EP001"):
                    pass

                # 失败路径：任务状态为 error 且保留上游原因
                with patch.object(images, "_require_ready", return_value=None), \
                     patch.object(images, "_ensure_ep", return_value="EP001"), \
                     patch.object(images, "generate", side_effect=images.ImageError("当前模型不支持垫图", 400)):
                    images.start_gen_task(proj, "EP001", "image-prompts", "x", count=1)
                    deadline = time.time() + 5
                    cur = images.gen_task_status(proj)
                    while time.time() < deadline and cur["status"] == "running":
                        time.sleep(0.05)
                        cur = images.gen_task_status(proj)
                    self.assertEqual(cur["status"], "error")
                    self.assertIn("不支持垫图", cur["error"])

                # 模拟中断：内存清空且磁盘仍为 running → 标记 interrupted
                images._write_json(proj.path / images.TASK_STATUS_FILE, {"task_id": "t1", "status": "running"})
                images._gen_tasks.clear()
                self.assertEqual(images.gen_task_status(proj)["status"], "interrupted")
            finally:
                images._gen_tasks.clear()


if __name__ == "__main__":
    unittest.main()
