import json
import unittest
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_catalog import list_videos
from cdzl_drama.workspace_scope import bind_workspace


class AdapterTests(unittest.TestCase):
    def setUp(self):
        self.root = Path(self.enterContext(TemporaryDirectory())).resolve()
        ws = self.enterContext(bind_workspace(self.root, 'YWxpY2U'))
        (ws.projects / 'demo').mkdir(parents=True)
        self.api = self.enterContext(patch('cdzl_drama.render_adapter.urlopen'))
        self.job = RenderSubmission('demo', 'EP001', {'1': {'class_type': 'SaveVideo', 'inputs': {}}},
                                    'drama', 'http://example.invalid')

    def reply(self, value):
        self.api.return_value = BytesIO(json.dumps(value).encode())

    def test_only_acknowledged_successful_task_registers(self):
        self.reply({'prompt_id': 'example-job'})
        key = self.job.submit()
        request = self.api.call_args.args[0]
        self.assertEqual(request.full_url, 'http://example.invalid/prompt')
        graph = json.loads(request.data)['prompt']
        folder, stem = graph['1']['inputs']['filename_prefix'].rsplit('/', 1)
        self.assertEqual(folder, key.directory('drama'))
        with self.assertRaises(RuntimeError):
            self.job.submit()
        with bind_workspace(self.root, 'Ym9i'):
            with self.assertRaises(PermissionError):
                self.job.collect()
        self.api.assert_called_once()
        self.reply({})
        self.assertEqual(self.job.collect()['state'], 'pending')
        self.assertEqual(self.api.call_args.args[0].full_url, 'http://example.invalid/history/example-job')
        self.assertEqual(list_videos('demo', 'EP001', 'drama')['items'], [])
        video = {'filename': stem + '_00001_.mp4', 'type': 'output', 'subfolder': folder}
        history = {'example-job': {'status': {'completed': True, 'status_str': 'success'},
                                   'outputs': {'1': {'videos': [video]}}}}
        for _ in range(2):
            self.reply(history)
            result = self.job.collect()
            self.assertEqual(result['state'], 'registered')
            self.assertEqual(result['items'], list_videos('demo', 'EP001', 'drama')['items'])
            self.assertEqual(len(result['items']), 1)

    def test_error_and_empty_outputs_do_not_register(self):
        self.reply({'prompt_id': 'job'})
        self.job.submit()
        self.reply({'job': {'status': {'status_str': 'error'}}})
        self.assertEqual(self.job.collect()['state'], 'failed')
        self.reply({'job': {'status': {'completed': True, 'status_str': 'success'}, 'outputs': {}}})
        with self.assertRaises(ValueError):
            self.job.collect()
        self.assertEqual(list_videos('demo', 'EP001', 'drama')['items'], [])
