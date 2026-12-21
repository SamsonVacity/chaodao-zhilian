import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import source_extract as extract
from cdzl_drama.workspace_scope import bind_workspace, current_workspace


class ExtractWorkspace(unittest.TestCase):
    def test_start_captures_authenticated_owner_before_dispatch(self):
        observed = []
        def capture(pid, directory, queue, stop):
            observed.append((current_workspace().owner, directory))

        with tempfile.TemporaryDirectory() as tmp, patch.object(extract, '_runs', {}), \
                patch.object(extract, '_worker', capture), patch.object(extract, 'status'), \
                patch.object(extract, '_save') as save, patch.object(extract.skills, 'load'), \
                patch.object(extract, 'plan', return_value={'from': 1, 'to': 1, 'overwrite': False, 'queue': []}), \
                patch.object(extract, 'config'), patch.object(extract.threading, 'Thread') as thread:
            with bind_workspace(Path(tmp), 'YWxpY2U') as alice:
                own = alice.projects / 'fixture'
                own.mkdir(parents=True)
                with bind_workspace(Path(tmp), 'Ym9i'):
                    with self.assertRaises(FileNotFoundError):
                        extract.start('fixture', own, {})
                    thread.assert_not_called()
                extract.start('fixture', own, {'user_id':'ignored'})
                self.assertEqual(save.call_args.args[1]['user_id'], 'alice')
                thread.return_value.start.assert_called_once()
                job = thread.call_args.kwargs
            job['target'](*job['args'])
            self.assertEqual(observed, [('alice', own)])
            with self.assertRaises(PermissionError):
                current_workspace()
