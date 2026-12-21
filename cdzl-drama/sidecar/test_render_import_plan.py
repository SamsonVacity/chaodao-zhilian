from dataclasses import replace
from hashlib import sha256
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from cdzl_drama.output_key import RenderKey
from cdzl_drama.render_import_plan import ReviewedVideo, plan_copies
from cdzl_drama.workspace_scope import bind_workspace


class ImportPlanTests(unittest.TestCase):
    def test_preview_never_creates_destinations_or_guesses_ownership(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            output = base / 'output'
            source = output / 'drama' / 'EP001' / 'legacy.mp4'
            source.parent.mkdir(parents=True)
            source.write_bytes(b'synthetic video')
            key = RenderKey.allocate('demo', 'EP001')
            row = ReviewedVideo('alice', key, source.name, sha256(source.read_bytes()).hexdigest())
            with bind_workspace(base / 'accounts', 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                before = set(base.rglob('*'))
                self.assertEqual(plan_copies(output, 'drama', []), [])
                plan, = plan_copies(output, 'drama', [row])
                self.assertEqual(plan.destination.parent, output / key.directory('drama'))
                self.assertEqual(plan.result.location('drama')['filename'], plan.destination.name)
                for batch in ([row,row], [replace(row, owner='')], [replace(row, owner='bob')],
                              [replace(row, expected_sha256='0'*64)], [replace(row, source_name='a/b.mp4')]):
                    with self.assertRaises(ValueError):
                        plan_copies(output, 'drama', batch)
                self.assertEqual(before, set(base.rglob('*')))
                self.assertEqual(source.read_bytes(), b'synthetic video')
                plan.destination.parent.mkdir(parents=True)
                with self.assertRaises(ValueError):
                    plan_copies(output, 'drama', [row])
