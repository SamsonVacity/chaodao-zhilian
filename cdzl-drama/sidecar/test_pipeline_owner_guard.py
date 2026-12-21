from pathlib import Path
from tempfile import TemporaryDirectory
import unittest

from cdzl_drama import pipeline
from cdzl_drama.project import Project
from cdzl_drama.workspace_scope import bind_workspace


class PipelineOwnerGuard(unittest.TestCase):
    def test_cached_project_reference_cannot_cross_owners(self):
        with TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            with bind_workspace(root, 'YWxpY2U') as alice:
                directory = alice.projects / 'same'
                directory.mkdir(parents=True)
                original = Project(directory, {'id': 'same'})
                pipeline.save_state(original, {'episodes': {'EP001': {'status': 'draft'}}})
            with self.assertRaises(PermissionError):
                pipeline.load_state(original)
            with bind_workspace(root, 'Ym9i') as bob:
                (bob.projects / 'same').mkdir(parents=True)
                with self.assertRaises(FileNotFoundError):
                    pipeline.load_state(original)
                update = {'episodes': {}}
                with self.assertRaises(FileNotFoundError):
                    pipeline.save_state(original, update)
                self.assertEqual(update, {'episodes': {}})
                self.assertEqual(list((bob.projects / 'same').iterdir()), [])
            with bind_workspace(root, 'YWxpY2U'):
                self.assertEqual(pipeline.episode_state(original, 'EP001'), {'status': 'draft'})
