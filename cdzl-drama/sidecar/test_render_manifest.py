import tempfile
import unittest
from pathlib import Path

from cdzl_drama.render_manifest import record_outputs, resolve_video
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.output_key import RenderKey
from cdzl_drama.workspace_scope import bind_workspace


class ReceiptTests(unittest.TestCase):
    def test_publish_retry_conflict_and_reopen(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            with bind_workspace(base, 'YWxpY2U') as ws:
                (ws.projects / 'one').mkdir(parents=True)
                (ws.projects / 'two').mkdir()
                template = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
                key, graph = prepare_video_workflow(template, 'one', 'EP001', 'drama')
                name = 'clip-01_00001_.mp4'
                entry = {'filename': name, 'type': 'output', 'subfolder': key.directory('drama')}
                outputs = {'1': {'videos': [entry]}}
                self.assertEqual(record_outputs(key, 'drama', graph, {}), [])
                with self.assertRaises(FileNotFoundError):
                    resolve_video(key, 'drama', name)
                saved = record_outputs(key, 'drama', graph, outputs)
                self.assertEqual(saved, record_outputs(key, 'drama', graph, outputs))
                self.assertEqual(set(saved[0]), {'name', 'projectId', 'taskId', 'episode'})
                changed = 'clip-01_00002_.mp4'
                with self.assertRaises(ValueError):
                    record_outputs(key, 'drama', graph, {'1': {'videos': [{**entry, 'filename': changed}]}})
                with self.assertRaises(FileNotFoundError):
                    resolve_video(key, 'drama', changed)
                with self.assertRaises(FileNotFoundError):
                    resolve_video(RenderKey('two', key.episode, key.task_id), 'drama', name)
            with bind_workspace(base, 'Ym9i') as ws:
                (ws.projects / 'one').mkdir(parents=True)
                with self.assertRaises(FileNotFoundError):
                    resolve_video(key, 'drama', name)
            with bind_workspace(base, 'YWxpY2U'):
                self.assertEqual(resolve_video(key, 'drama', name), entry)
