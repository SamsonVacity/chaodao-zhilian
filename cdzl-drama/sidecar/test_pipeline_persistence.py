"""Persist pipeline progress through the same project loader used by the sidecar."""
import json
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from threading import Barrier

from cdzl_drama import pipeline
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.workspace_scope import bind_workspace


class PipelinePersistence(unittest.TestCase):
    def test_same_episode_progress_survives_reopen_and_independent_stop(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            ready = Barrier(2, timeout=5)
            stopped = Barrier(2, timeout=5)
            owners = [('YWxpY2U', 'draft'), ('Ym9i', 'passed')]

            def run(header, state):
                with bind_workspace(root, header) as ws:
                    folder = ws.projects / 'same'
                    folder.mkdir(parents=True)
                    (folder / (META_STEM + '.json')).write_text(json.dumps({'title': 'same'}), encoding='utf8')
                    project = Project.load('same')
                    event = pipeline._begin('same', 'EP001')
                    try:
                        pipeline.save_state(project, {'episodes': {'EP001': {'status': state}}})
                        ready.wait()
                        if state == 'draft':
                            self.assertTrue(pipeline.stop('same', 'EP001'))
                        stopped.wait()
                        self.assertEqual(event.is_set(), state == 'draft')
                        self.assertEqual(pipeline.episode_state(project, 'EP001'), {'status': state})
                    finally:
                        pipeline._end('same', 'EP001')

            with ThreadPoolExecutor(max_workers=2) as pool:
                jobs = [pool.submit(run, *args) for args in owners]
                for job in jobs:
                    job.result(timeout=12)
            for header, state in owners:
                with bind_workspace(root, header):
                    self.assertFalse(pipeline.is_running('same'))
                    self.assertEqual(pipeline.episode_state(Project.load('same'), 'EP001'), {'status': state})
