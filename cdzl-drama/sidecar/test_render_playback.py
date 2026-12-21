import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
from cdzl_drama.render_manifest import record_outputs
from cdzl_drama.render_playback import check_episode
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.workspace_scope import bind_workspace


class PlaybackRehearsal(unittest.TestCase):
    def test_catalog_recheck_counts_only_owned_receipts_and_handles_removal(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(root, owner) as ws:
                    (ws.projects / 'sample').mkdir(parents=True)
            with bind_workspace(root, 'YWxpY2U') as ws:
                key, graph = prepare_video_workflow({'1': {'class_type': 'SaveVideo', 'inputs': {}}},
                                                     'sample', 'EP001', 'drama')
                entry = {'filename': 'clip-01_00001_.mp4', 'type': 'output', 'subfolder': key.directory('drama')}
                record_outputs(key, 'drama', graph, {'1': {'videos': [entry]}})
                self.assertEqual(check_episode('sample', 'EP001', 'drama'),
                                 {'verifiedFiles': 1, 'unavailableReceipts': 0, 'unresolvedFiles': 0})
                with patch('cdzl_drama.render_playback.resolve_video', side_effect=FileNotFoundError):
                    self.assertEqual(check_episode('sample', 'EP001', 'drama')['unresolvedFiles'], 1)
                self.assertEqual(check_episode('sample', 'EP001', 'other')['unavailableReceipts'], 1)
            with bind_workspace(root, 'Ym9i'):
                self.assertEqual(check_episode('sample', 'EP001', 'drama')['verifiedFiles'], 0)
