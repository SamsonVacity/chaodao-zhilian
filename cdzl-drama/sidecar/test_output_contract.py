from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from cdzl_drama.workspace_scope import bind_job, bind_workspace, current_workspace


class OutputContract(unittest.TestCase):
    def test_delayed_output_key_matches_reopened_workspace(self):
        def resolve():
            return current_workspace().video_directory('studio/renders', 'EP001')

        with TemporaryDirectory() as tmp, ThreadPoolExecutor(max_workers=1) as pool:
            root = Path(tmp)
            keys = set()
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(root, owner):
                    job = bind_job(resolve)
                key = pool.submit(job).result(timeout=5)
                with bind_workspace(root, owner) as ws:
                    self.assertEqual(resolve(), key)
                    self.assertEqual(key, f'studio/renders/accounts/{ws.root.name}/EP001')
                    self.assertNotEqual(key, ws.video_directory('studio/renders', 'EP002'))
                keys.add(key)
            self.assertEqual(len(keys), 2)

    def test_invalid_config_never_produces_a_directory(self):
        with TemporaryDirectory() as tmp, bind_workspace(Path(tmp), 'YWxpY2U') as ws:
            for prefix in ('', '/absolute', 'a//b', 'a/../b', 'a\\b'):
                with self.assertRaises(ValueError):
                    ws.video_directory(prefix, 'EP001')
