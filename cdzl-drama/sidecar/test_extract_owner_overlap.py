"""Regression for same-id projects submitted by distinct authenticated owners."""
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import source_extract as extract
from cdzl_drama.workspace_scope import bind_workspace


class ExtractOwnerOverlap(unittest.TestCase):
    def test_concurrent_owners_and_same_owner_duplicate(self):
        queue = {'from': 1, 'to': 1, 'overwrite': False, 'queue': []}
        with tempfile.TemporaryDirectory() as tmp, patch.object(extract, '_runs', {}), \
                patch.object(extract, '_save'), patch.object(extract, 'status'), \
                patch.object(extract.skills, 'load'), patch.object(extract, 'plan', return_value=queue), \
                patch.object(extract, 'config'), patch.object(threading, 'Thread') as thread:
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(Path(tmp), owner) as ws:
                    directory = ws.projects / 'same'
                    directory.mkdir(parents=True)
                    extract.start('same', directory, {})
                    with self.assertRaises(extract.SourceExtractError):
                        extract.start('same', directory, {})
            self.assertEqual(thread.call_count, 2)
            events = [call.kwargs['args'][-1] for call in thread.call_args_list]
            self.assertIsNot(events[0], events[1])
            self.assertFalse(any(event.is_set() for event in events))

    def test_failed_skill_lookup_allows_retry_and_only_owner_can_stop(self):
        # Exercise startup cleanup after a missing skill,
        # without starting model calls or contacting a notification service.
        queue = {'from': 1, 'to': 1, 'overwrite': False, 'queue': []}
        with tempfile.TemporaryDirectory() as tmp, patch.object(extract, '_runs', {}), \
                patch.object(extract, '_save'), patch.object(extract, 'status'), \
                patch.object(extract.skills, 'load', side_effect=[None, object()]), \
                patch.object(extract, 'plan', return_value=queue), \
                patch.object(extract, 'config'), patch.object(threading, 'Thread') as thread:
            with bind_workspace(Path(tmp), 'YWxpY2U') as alice:
                project = alice.projects / 'same'
                project.mkdir(parents=True)
                with self.assertRaises(FileNotFoundError):
                    extract.start('same', project, {})
                self.assertFalse(extract.stop('same'))
                thread.assert_not_called()
                extract.start('same', project, {})
                event = thread.call_args.kwargs['args'][-1]
            with bind_workspace(Path(tmp), 'Ym9i'):
                self.assertFalse(extract.stop('same'))
                self.assertFalse(event.is_set())
            with bind_workspace(Path(tmp), 'YWxpY2U'):
                self.assertTrue(extract.stop('same'))
                self.assertTrue(event.is_set())

    def test_save_and_dispatch_failure_release_only_the_failed_owner(self):
        queue = {'from': 1, 'to': 1, 'overwrite': False, 'queue': []}
        with tempfile.TemporaryDirectory() as tmp, patch.object(extract, '_runs', {}), \
                patch.object(extract, '_save') as save, patch.object(extract, 'status'), \
                patch.object(extract.skills, 'load'), patch.object(extract, 'config'), \
                patch.object(extract, 'plan', return_value=queue), patch.object(threading, 'Thread') as thread:
            with bind_workspace(Path(tmp), 'YWxpY2U') as alice:
                a = alice.projects / 'same'
                a.mkdir(parents=True)
                extract.start('same', a, {})
                first = thread.call_args.kwargs['args'][-1]
            with bind_workspace(Path(tmp), 'Ym9i') as bob:
                b = bob.projects / 'same'
                b.mkdir(parents=True)
                for operation in (save, thread.return_value.start):
                    operation.side_effect = OSError('fixture')
                    with self.assertRaises(OSError):
                        extract.start('same', b, {})
                    operation.side_effect = None
                    self.assertFalse(extract.stop('same'))
                extract.start('same', b, {})
                self.assertTrue(extract.stop('same'))
                self.assertFalse(first.is_set())
            with bind_workspace(Path(tmp), 'YWxpY2U'):
                self.assertTrue(extract.stop('same'))
                self.assertTrue(first.is_set())
