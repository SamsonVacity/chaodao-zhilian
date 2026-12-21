import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch
from cdzl_drama.config import config
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_routes import render_request
from cdzl_drama.workspace_scope import bind_workspace


class PendingJobsTests(unittest.TestCase):
    def test_catalog_reports_only_owned_pending_identifiers_without_resubmission(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(config, 'comfy_url', 'http://example.invalid/'):
            root = Path(tmp).resolve()
            graph = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
            query = {'projectId': ['demo'], 'ep': ['EP001'], 'includeJobs': ['1']}
            def catalog():
                handler = Mock()
                render_request(handler, query, 'drama')
                handler._json.assert_called_once()
                return handler._json.call_args.args[0]
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                lost = RenderSubmission('demo', 'EP001', graph, 'drama', config.comfy_url)
                known = RenderSubmission('demo', 'EP001', graph, 'drama', config.comfy_url)
                with patch.object(RenderSubmission, '_request', side_effect=[TimeoutError(), {'prompt_id':'upstream-private'}]) as api:
                    with self.assertRaises(TimeoutError):
                        lost.submit()
                    known.submit()
                    data = catalog()
                    self.assertEqual(api.call_count, 2)
                self.assertEqual({j['taskId']:j['state'] for j in data['jobs']},
                                 {lost.key.task_id:'unconfirmed', known.key.task_id:'acknowledged'})
                self.assertNotIn('upstream-private', str(data))
                self.assertNotIn(ws.root.name, str(data))
                self.assertEqual(data['unreadableJobs'], 0)
                (ws.projects / 'demo' / '.cdzl-jobs' / 'EP001' / 'broken.intent').write_text('{')
                self.assertEqual(catalog()['unreadableJobs'], 1)
            with bind_workspace(root, 'Ym9i') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                self.assertEqual(catalog()['jobs'], [])
                self.assertEqual(catalog()['unreadableJobs'], 0)
