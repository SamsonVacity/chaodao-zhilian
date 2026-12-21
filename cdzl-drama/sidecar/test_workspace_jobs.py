import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from cdzl_drama.workspace_scope import bind_job, bind_workspace, current_workspace


class WorkspaceJobs(unittest.TestCase):
    def test_delayed_jobs_use_captured_owner_and_release_worker_after_error(self):
        def record(filename, *, fail=False):
            ws = current_workspace()
            ws.projects.mkdir(parents=True, exist_ok=True)
            (ws.projects / filename).write_text(ws.owner, encoding='utf8')
            if fail:
                raise RuntimeError('fixture')
            return ws.owner

        with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=1) as pool:
            with bind_workspace(Path(tmp), 'YWxpY2U') as alice:
                first = bind_job(record)
            with bind_workspace(Path(tmp), 'Ym9i') as bob:
                second = bind_job(record)
            # Both HTTP scopes have already closed when the worker begins.
            with self.assertRaises(RuntimeError):
                pool.submit(first, 'same.txt', fail=True).result(timeout=5)
            with self.assertRaises(PermissionError):
                pool.submit(current_workspace).result(timeout=5)
            self.assertEqual(pool.submit(second, 'same.txt').result(timeout=5), 'bob')
            self.assertEqual(pool.submit(first, 'again.txt').result(timeout=5), 'alice')
            with self.assertRaises(PermissionError):
                pool.submit(current_workspace).result(timeout=5)
            for ws in (alice, bob):
                self.assertEqual((ws.projects / 'same.txt').read_text(encoding='utf8'), ws.owner)
            self.assertFalse((bob.projects / 'again.txt').exists())

    def test_no_unbound_enqueue_and_nested_scope_restored(self):
        with self.assertRaises(PermissionError):
            bind_job(current_workspace)
        with tempfile.TemporaryDirectory() as tmp:
            with bind_workspace(Path(tmp), 'YWxpY2U') as alice:
                callback = bind_job(current_workspace)
            with bind_workspace(Path(tmp), 'Ym9i') as bob:
                self.assertIs(callback(), alice)
                self.assertIs(current_workspace(), bob)
