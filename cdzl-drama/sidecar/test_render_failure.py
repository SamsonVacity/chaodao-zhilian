from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import Mock, patch

from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_checkpoint import mark_failed, submission_state
from cdzl_drama.render_pending import pending_jobs
from cdzl_drama.render_routes import reconcile_render
from cdzl_drama.workspace_scope import bind_workspace


class FailedRenderTests(TestCase):
    def test_failure_survives_reopen_without_releasing_unconfirmed_jobs(self):
        template = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
        base = 'http://example.invalid'
        with TemporaryDirectory() as tmp, patch.object(RenderSubmission, '_request') as api:
            root = Path(tmp).resolve()
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                job = RenderSubmission('demo', 'EP001', template, 'drama', base)
                api.return_value = {'prompt_id': 'fixture'}
                key = job.submit()
                with self.assertRaises(ValueError):
                    mark_failed(key, 'drama', base, 'wrong')
                self.assertEqual(submission_state(key, 'drama', base), 'acknowledged')
                lost = RenderSubmission('demo', 'EP001', template, 'drama', base)
                api.side_effect = TimeoutError()
                with self.assertRaises(TimeoutError):
                    lost.submit()
                api.side_effect = None
                api.return_value = {'fixture': {'status': {'status_str': 'error', 'completed': False}}}
                self.assertEqual(job.collect()['state'], 'failed')
                api.reset_mock()
            with bind_workspace(root, 'YWxpY2U'):
                self.assertEqual(submission_state(key, 'drama', base), 'failed')
                listing = pending_jobs('demo', 'EP001', 'drama', base, set())
                self.assertEqual(listing['jobs'], [{'taskId': lost.key.task_id, 'state': 'unconfirmed'}])
                handler = Mock()
                reconcile_render(handler, {'projectId':'demo','ep':'EP001','taskId':key.task_id}, 'drama', base)
                handler._json.assert_called_once_with({'state':'failed','items':[]})
                api.assert_not_called()
