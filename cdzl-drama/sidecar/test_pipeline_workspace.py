import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from cdzl_drama import pipeline as pipe
from cdzl_drama.workspace_scope import bind_workspace


class PipelineWorkspace(unittest.TestCase):
    def test_episode_and_series_controls_are_personal(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(pipe, '_runs', {}), patch.object(pipe, '_series', {}):
            base = Path(tmp)
            with self.assertRaises(PermissionError):
                pipe._begin('same', 'EP001')
            with bind_workspace(base, 'YWxpY2U'):
                first = pipe._begin('same', 'EP001')
                with self.assertRaises(pipe.PipelineBusy):
                    pipe._begin('same', 'EP001')
                season = threading.Event()
                pipe._series[pipe._series_key('same')] = season
                self.assertTrue(pipe.series_running('same'))
                self.assertTrue(pipe.busy('same', 'EP002'))
            with bind_workspace(base, 'Ym9i'):
                self.assertFalse(pipe.series_running('same'))
                self.assertFalse(pipe.is_running('same'))
                self.assertFalse(pipe.stop('same', 'EP001'))
                second = pipe._begin('same', 'EP001')
                self.assertTrue(pipe.is_running('same'))
            with bind_workspace(base, 'YWxpY2U'):
                self.assertTrue(pipe.stop('same', 'EP002'))
                self.assertTrue(season.is_set())
                self.assertTrue(first.is_set())
                self.assertFalse(second.is_set())
                pipe._end('same', 'EP001')
            with bind_workspace(base, 'Ym9i'):
                self.assertTrue(pipe.busy('same', 'EP001'))
                self.assertTrue(pipe.stop('same', 'EP001'))
                self.assertTrue(second.is_set())
                pipe._end('same', 'EP001')
                self.assertFalse(pipe.is_running('same'))
