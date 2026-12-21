from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_checkpoint import submission_state, reserve_submission
from cdzl_drama.workspace_scope import bind_workspace


class UncertainSubmission(unittest.TestCase):
    def test_lost_ack_is_not_a_completed_job_or_an_automatic_retry(self):
        url = 'http://example.invalid'
        graph = {'1': {'class_type': 'SaveVideo', 'inputs': {'notes': 'private-text'}}}
        with TemporaryDirectory() as tmp, patch.object(RenderSubmission, '_request', side_effect=TimeoutError) as api:
            root = Path(tmp).resolve()
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                job = RenderSubmission('demo', 'EP001', graph, 'drama', url)
                with self.assertRaises(TimeoutError):
                    job.submit()
                with self.assertRaises(RuntimeError):
                    job.submit()
                intent = next(ws.projects.rglob('*.intent')).read_text(encoding='utf8')
                self.assertNotIn('private-text', intent)
                self.assertNotIn(url, intent)
            with bind_workspace(root, 'Ym9i') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                with self.assertRaises(FileNotFoundError):
                    submission_state(job.key, 'drama', url)
            with bind_workspace(root, 'YWxpY2U'):
                self.assertEqual(submission_state(job.key, 'drama', url), 'unconfirmed')
                with self.assertRaises(FileExistsError):
                    reserve_submission(job.key, 'drama', url, job._graph)
                with self.assertRaises(FileNotFoundError):
                    RenderSubmission.resume(job.key, 'drama', url)
            api.assert_called_once()

    def test_checkpoint_has_priority_over_intent(self):
        url = 'http://example.invalid'
        with TemporaryDirectory() as tmp, bind_workspace(Path(tmp), 'YWxpY2U') as ws, \
                patch.object(RenderSubmission, '_request', return_value={'prompt_id': 'fixture'}):
            (ws.projects / 'demo').mkdir(parents=True)
            job = RenderSubmission('demo', 'EP001', {'1': {'class_type': 'SaveVideo', 'inputs': {}}}, 'drama', url)
            key = job.submit()
            self.assertEqual(submission_state(key, 'drama', url), 'acknowledged')
