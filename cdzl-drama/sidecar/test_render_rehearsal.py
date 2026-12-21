import tempfile
import unittest
from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.output_key import RenderKey
from cdzl_drama.render_import_plan import ReviewedVideo
from cdzl_drama.render_rehearsal import rehearse
from cdzl_drama.workspace_scope import bind_workspace


class RehearsalTests(unittest.TestCase):
    def setUp(self):
        base = Path(self.enterContext(tempfile.TemporaryDirectory())).resolve()
        self.ws = self.enterContext(bind_workspace(base / 'accounts', 'YWxpY2U'))
        (self.ws.projects / 'demo').mkdir(parents=True)
        self.output = base / 'output'
        self.scratch = base / 'scratch'
        self.scratch.mkdir()
        self.rows = []
        for i in range(2):
            source = self.output / 'drama' / 'EP001' / f'part-{i}.mp4'
            source.parent.mkdir(parents=True, exist_ok=True)
            source.write_bytes(bytes([i]) * 1025)
            self.rows.append(ReviewedVideo('alice', RenderKey.allocate('demo', 'EP001'), source.name,
                                           sha256(source.read_bytes()).hexdigest()))

    def run_plan(self, rows):
        return rehearse(self.output, 'drama', rows, self.scratch)

    def test_verified_batch_and_rollback_leave_originals_unchanged(self):
        results = self.run_plan(self.rows)
        self.assertEqual([r['sha256'] for r in results], [r.expected_sha256 for r in self.rows])
        for row in self.rows:
            original = self.output / 'drama' / 'EP001' / row.source_name
            copy = self.scratch / 'rolled-back' / row.key.directory('drama') / 'clip-01_00001_.mp4'
            self.assertEqual(original.read_bytes(), copy.read_bytes())
            self.assertFalse((self.output / row.key.directory('drama')).exists())
        self.assertFalse((self.scratch / 'staged').exists())
        self.assertEqual(list((self.ws.projects / 'demo').iterdir()), [])
        with self.assertRaises(ValueError):
            self.run_plan(self.rows)

    def test_whole_batch_checked_before_copy(self):
        with self.assertRaises(ValueError):
            self.run_plan([self.rows[0], replace(self.rows[1], owner='bob')])
        self.assertEqual(list(self.scratch.iterdir()), [])
        with self.assertRaises(ValueError):
            rehearse(self.output, 'drama', self.rows, self.ws.projects / 'demo')

    def test_failed_integrity_check_quarantines_staging_only(self):
        with patch('cdzl_drama.render_rehearsal.file_digest', return_value='mismatch'):
            with self.assertRaisesRegex(ValueError, 'verification failed'):
                self.run_plan(self.rows)
        self.assertFalse((self.scratch / 'staged').exists())
        self.assertTrue((self.scratch / 'rolled-back').is_dir())
        self.assertEqual(len(list(self.output.rglob('*.mp4'))), 2)
