import tempfile
import unittest
from pathlib import Path
from unittest.mock import Mock, patch

from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_catalog import list_videos
from cdzl_drama.render_routes import reconcile_render
from cdzl_drama.workspace_scope import bind_workspace


class RenderReconcile(unittest.TestCase):
    def test_uses_existing_history_only_and_never_guesses_owner(self):
        url = 'http://example.invalid/'
        template = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
        with tempfile.TemporaryDirectory() as tmp, patch.object(RenderSubmission, '_request') as api:
            root = Path(tmp).resolve()
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                api.return_value = {'prompt_id': 'fixture'}
                key = RenderSubmission('demo', 'EP001', template, 'drama', url).submit()
                payload = {'projectId': 'demo', 'ep': 'EP001', 'taskId': key.task_id}
                api.reset_mock()
            with bind_workspace(root, 'Ym9i') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                handler = Mock()
                reconcile_render(handler, payload, 'drama', url)
                self.assertEqual(handler._err.call_args.args[0], 404)
                api.assert_not_called()
            with bind_workspace(root, 'YWxpY2U'):
                handler = Mock()
                reconcile_render(handler, dict(payload, owner='bob'), 'drama', url)
                self.assertEqual(handler._err.call_args.args[0], 400)
                api.assert_not_called()
                api.return_value = {}
                reconcile_render(handler, payload, 'drama', url)
                handler._json.assert_called_once_with({'state': 'pending', 'items': []})
                api.assert_called_once_with('/history/fixture')
                item = {'filename': 'clip-01_00001_.mp4', 'type': 'output', 'subfolder': key.directory('drama')}
                api.return_value = {'fixture': {'status': {'completed': True, 'status_str': 'success'},
                                                'outputs': {'1': {'videos': [item]}}}}
                reconcile_render(handler, payload, 'drama', url)
                self.assertEqual(handler._json.call_args.args[0]['state'], 'registered')
                self.assertEqual(len(list_videos('demo', 'EP001', 'drama')['items']), 1)
                self.assertTrue(all(c.args == ('/history/fixture',) for c in api.call_args_list))
                lost = RenderSubmission('demo', 'EP001', template, 'drama', url)
                api.side_effect = TimeoutError()
                with self.assertRaises(TimeoutError):
                    lost.submit()
                api.reset_mock()
                reconcile_render(handler, dict(payload, taskId=lost.key.task_id), 'drama', url)
                self.assertEqual(handler._json.call_args.args[0]['state'], 'unconfirmed')
                api.assert_not_called()
