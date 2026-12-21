import base64
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

from cdzl_drama.workspace_scope import bind_workspace, current_workspace, decode_owner


class WorkspaceTests(unittest.TestCase):
    def test_canonical_owner(self):
        self.assertEqual(decode_owner('YWxpY2U'), 'alice')
        for invalid in (None, '', 'YQ==', 'YQ ', 'Y', 'YQY', 'YR', '_w', 'A' * 513):
            with self.assertRaises(PermissionError):
                decode_owner(invalid)

    def test_concurrent_project_and_trash_roots(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            legacy = root / 'legacy'
            legacy.mkdir()
            (legacy / 'fixture').write_text('unassigned')
            barrier = Barrier(3)

            def worker(owner):
                header = base64.urlsafe_b64encode(owner.encode()).decode().rstrip('=')
                with bind_workspace(root / 'accounts', header) as ws:
                    for folder in (ws.projects, ws.trash):
                        folder.mkdir(parents=True)
                        (folder / 'fixture').write_text(owner)
                    barrier.wait(timeout=5)
                    for folder in (current_workspace().projects, current_workspace().trash):
                        self.assertEqual((folder / 'fixture').read_text(), owner)
                with self.assertRaises(PermissionError):
                    current_workspace()
                return ws.root

            with ThreadPoolExecutor(max_workers=3) as pool:
                roots = list(pool.map(worker, ['alice', 'ALICE', 'bob']))
            self.assertEqual(len(set(roots)), 3)
            self.assertEqual((legacy / 'fixture').read_text(), 'unassigned')

    def test_error_restores_scope(self):
        with tempfile.TemporaryDirectory() as tmp:
            with self.assertRaises(RuntimeError):
                with bind_workspace(Path(tmp), 'YWxpY2U'):
                    raise RuntimeError('fixture')
            with self.assertRaises(PermissionError):
                current_workspace()


class UpstreamBoundaryTests(unittest.TestCase):
    def test_requires_verified_service_and_single_owner(self):
        from email.message import Message
        from secrets import token_urlsafe
        from cdzl_drama.workspace_scope import authenticated_workspace

        key = token_urlsafe(32)
        with tempfile.TemporaryDirectory() as tmp:
            for configured, supplied, owners in (
                ('', [''], ['YWxpY2U']),
                (key, [], ['YWxpY2U']),
                (key, [token_urlsafe(32)], ['YWxpY2U']),
                (key, [key, key], ['YWxpY2U']),
                (key, [key], []),
                (key, [key], ['YWxpY2U', 'Ym9i']),
                (key, [key], ['!']),
            ):
                headers = Message()
                for value in supplied:
                    headers['X-CDZL-Service-Key'] = value
                for value in owners:
                    headers['X-CDZL-Owner'] = value
                with self.assertRaises(PermissionError):
                    with authenticated_workspace(Path(tmp), headers, configured):
                        self.fail('Unexpected workspace')
                with self.assertRaises(PermissionError):
                    current_workspace()
            self.assertEqual(list(Path(tmp).iterdir()), [])
            headers = Message()
            headers['X-CDZL-Service-Key'] = key
            headers['X-CDZL-Owner'] = 'YWxpY2U'
            with authenticated_workspace(Path(tmp), headers, key) as ws:
                self.assertEqual(ws.owner, 'alice')
                self.assertIs(current_workspace(), ws)
            with self.assertRaises(PermissionError):
                current_workspace()
