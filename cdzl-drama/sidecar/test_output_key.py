import tempfile
import unittest
from pathlib import Path
from concurrent.futures import ThreadPoolExecutor

from cdzl_drama.output_key import RenderKey
from cdzl_drama.workspace_scope import bind_workspace, bind_job


class OutputKeyTests(unittest.TestCase):
    def test_same_episode_repeated_jobs_and_owners_never_share_a_directory(self):
        job = RenderKey.allocate('Demo', 'EP001')
        with self.assertRaises(PermissionError):
            job.directory('drama')
        with tempfile.TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=1) as pool:
            destinations = []
            for header in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(Path(tmp), header) as ws:
                    worker = bind_job(job.directory)
                    path = job.directory('drama')
                    self.assertTrue(path.startswith(f'drama/accounts/{ws.root.name}/projects/'))
                    destinations.extend([
                        path,
                        RenderKey('demo', job.episode, job.task_id).directory('drama'),
                        RenderKey(job.project_id, 'EP002', job.task_id).directory('drama'),
                        RenderKey.allocate(job.project_id, job.episode).directory('drama'),
                    ])
                self.assertEqual(pool.submit(worker, 'drama').result(timeout=5), path)
            self.assertEqual(len(set(destinations)), 8)

    def test_invalid_or_incomplete_keys_are_rejected(self):
        job = RenderKey.allocate('fixture', 'EP001')
        for invalid in ('', '.', '..', 'x/y', 'a\\b', 'x:', 'x\n'):
            with self.assertRaises(ValueError):
                RenderKey(invalid, job.episode, job.task_id)
        for ep, task in [('1', job.task_id), ('EP001', ''), ('EP001', '0'*32)]:
            with self.assertRaises(ValueError):
                RenderKey(job.project_id, ep, task)
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), 'YWxpY2U'):
            for prefix in ('', '/absolute', 'a/../b', 'a//b', 'a\\b'):
                with self.assertRaises(ValueError):
                    job.directory(prefix)
