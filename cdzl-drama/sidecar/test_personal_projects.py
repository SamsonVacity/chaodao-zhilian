import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from cdzl_drama.project import Project, META_STEM, trash_dir
from cdzl_drama.workspace_scope import bind_workspace


class PersonalProjects(unittest.TestCase):
    def test_same_project_id_and_trash_are_personal(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            with self.assertRaises(PermissionError):
                Project.list_all()
            with bind_workspace(base, 'YWxpY2U') as alice:
                folder = alice.projects / 'same'
                folder.mkdir(parents=True)
                (folder / (META_STEM + '.json')).write_text('{"title":"A"}')
                self.assertEqual(Project.load('same').meta['title'], 'A')
                self.assertEqual(trash_dir(), alice.trash)
                with bind_workspace(base, 'Ym9i') as bob:
                    self.assertEqual(Project.list_all(), [])
                    with self.assertRaises(FileNotFoundError):
                        Project.load('same')
                    own = bob.projects / 'same'
                    own.mkdir(parents=True)
                    (own / (META_STEM + '.json')).write_text('{"title":"B"}')
                    self.assertEqual(Project.load('same').meta['title'], 'B')
                    trash_dir().mkdir()
                    own.rename(trash_dir() / 'same')
                    self.assertEqual(Project.list_all(), [])
                self.assertFalse(trash_dir().exists())
                self.assertEqual(Project.load('same').meta['title'], 'A')
                with patch.object(Project, 'progress', return_value={}):
                    self.assertEqual([p['title'] for p in Project.list_all()], ['A'])
