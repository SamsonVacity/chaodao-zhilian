"""Personal document snapshots and restore: no external generator or live files."""
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from cdzl_drama.project import Project, META_STEM
from cdzl_drama.stages import BY_ID
from cdzl_drama.workspace_scope import bind_workspace


class PersonalVersions(unittest.TestCase):
    def test_restore_same_episode_only_changes_its_owner(self):
        stage = BY_ID['write']
        ep = 'EP001'
        owners = ('YWxpY2U', 'Ym9i')
        with TemporaryDirectory() as tmp, patch.object(Project, '_run_tool', side_effect=AssertionError('no external tool')):
            root = Path(tmp).resolve()
            snapshots = {}
            for identity in owners:
                with bind_workspace(root, identity) as ws:
                    folder = ws.projects / 'same'
                    folder.mkdir(parents=True)
                    (folder / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                    project = Project.load('same')
                    document = project.doc_path(stage, ep)
                    document.relative_to(folder)
                    document.parent.mkdir(parents=True, exist_ok=True)
                    old = '# Original ' + ws.owner + '\n'
                    document.write_text(old, encoding='utf8')
                    vid = project._snapshot_doc(stage, ep, old)
                    self.assertTrue(vid)
                    snapshots[identity] = vid
                    document.write_text('# Edited ' + ws.owner + '\n', encoding='utf8')
                    self.assertEqual(project.read_version(stage, ep, vid).strip(), old.strip())
            with bind_workspace(root, owners[0]):
                project = Project.load('same')
                project.restore_version(stage, ep, snapshots[owners[0]])
                self.assertEqual(project.read_doc(stage, ep).strip(), '# Original alice')
            with bind_workspace(root, owners[1]):
                project = Project.load('same')
                self.assertEqual(project.read_doc(stage, ep).strip(), '# Edited bob')
                self.assertEqual(project.read_version(stage, ep, snapshots[owners[1]]).strip(), '# Original bob')
                self.assertNotIn('alice', str(project.list_versions(stage, ep)))
