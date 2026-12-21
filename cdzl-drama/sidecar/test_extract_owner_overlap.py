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
