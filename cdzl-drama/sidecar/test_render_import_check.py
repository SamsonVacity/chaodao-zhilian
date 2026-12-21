from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from cdzl_drama.output_key import RenderKey
from cdzl_drama.render_import_check import check_rehearsal
from cdzl_drama.render_import_plan import ReviewedVideo
from cdzl_drama.render_rehearsal import rehearse
from cdzl_drama.workspace_scope import bind_workspace


class ImportCheckTests(unittest.TestCase):
    def test_reopen_and_check_full_batch_without_touching_project(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            # Keep the quarantine path below MAX_PATH on Windows test hosts.
            out, scratch = base / 'out', base / 's'
            scratch.mkdir()
            old = out / 'drama' / 'EP001'
            old.mkdir(parents=True)
            rows = []
            with bind_workspace(base / 'accounts', 'YWxpY2U') as ws:
                for pid in ('one', 'two'):
                    (ws.projects / pid).mkdir(parents=True)
                    key = RenderKey.allocate(pid, 'EP001')
                    name = pid + '.webm'
                    (old / name).write_bytes(pid.encode())
                    rows.append(ReviewedVideo('alice', key, name, sha256(pid.encode()).hexdigest()))
                rehearse(out, 'drama', rows, scratch)
            with bind_workspace(base / 'accounts', 'Ym9i'):
                with self.assertRaises(ValueError):
                    check_rehearsal(out, 'drama', rows, scratch)
            with bind_workspace(base / 'accounts', 'YWxpY2U') as ws:
                self.assertEqual(check_rehearsal(out, 'drama', rows, scratch),
                                 {'files': 2, 'bytes': 6, 'published': False})
                with self.assertRaisesRegex(ValueError, 'inventory'):
                    check_rehearsal(out, 'drama', rows[:1], scratch)
                next(scratch.rglob('*.webm')).write_bytes(b'bad')
                with self.assertRaisesRegex(ValueError, 'copy'):
                    check_rehearsal(out, 'drama', rows, scratch)
                self.assertEqual((old / 'one.webm').read_bytes(), b'one')
                self.assertEqual((old / 'two.webm').read_bytes(), b'two')
                self.assertFalse((out / 'drama' / 'accounts').exists())
                self.assertEqual(list(ws.projects.rglob('*.json')), [])
