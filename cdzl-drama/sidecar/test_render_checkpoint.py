import json
import tempfile
import unittest
from io import BytesIO
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.workspace_scope import bind_workspace


class CheckpointTests(unittest.TestCase):
    def test_reopen_without_template_or_repeat_submission(self):
        template = {'1': {'class_type': 'SaveVideo', 'inputs': {'notes': 'private-fixture'}},
                    '2': {'class_type': 'Text', 'inputs': {'text': 'private-fixture'}}}
        url = 'http://example.invalid'
        with tempfile.TemporaryDirectory() as tmp, patch('cdzl_drama.render_adapter.urlopen') as api:
            root = Path(tmp).resolve()
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                api.return_value = BytesIO(b'{"prompt_id":"fixture"}')
                key = RenderSubmission('demo', 'EP001', template, 'drama', url).submit()
                text = next(ws.projects.rglob('*.json')).read_text(encoding='utf8')
                self.assertNotIn('private-fixture', text)
                self.assertNotIn(url, text)
            with bind_workspace(root, 'Ym9i') as ws:
                (ws.projects / 'demo').mkdir(parents=True)
                with self.assertRaises(FileNotFoundError):
                    RenderSubmission.resume(key, 'drama', url)
            with bind_workspace(root, 'YWxpY2U'):
                with self.assertRaises(ValueError):
                    RenderSubmission.resume(key, 'drama', 'http://other.invalid')
                with self.assertRaises(ValueError):
                    RenderSubmission.resume(key, 'other', url)
                job = RenderSubmission.resume(key, 'drama', url + '/')
                with self.assertRaises(RuntimeError):
                    job.submit()
                api.assert_called_once()
                entry = {'type':'output', 'subfolder':key.directory('drama'), 'filename':'clip-01_00001_.mp4'}
                history = {'fixture': {'status': {'completed': True, 'status_str':'success'},
                                       'outputs': {'1': {'videos':[entry]}}}}
                api.return_value = BytesIO(json.dumps(history).encode())
                self.assertEqual(job.collect()['items'][0]['taskId'], key.task_id)
                self.assertEqual(api.call_args.args[0].get_method(), 'GET')
                self.assertEqual(api.call_count, 2)
