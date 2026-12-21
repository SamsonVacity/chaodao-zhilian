import tempfile
import unittest
from pathlib import Path

from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.workspace_scope import bind_workspace


class RenderWorkflowTests(unittest.TestCase):
    def test_personal_graphs_and_repeat_jobs(self):
        graph = {
            '1': {'class_type': 'LoadImage', 'inputs': {'image': 'sample.png'}},
            '2': {'class_type': 'SaveVideo', 'inputs': {'filename_prefix': 'legacy'}},
            '3': {'class_type': 'VHS_VideoCombine', 'inputs': {'save_output': True}},
        }
        paths = set()
        with tempfile.TemporaryDirectory() as tmp:
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(Path(tmp), owner) as ws:
                    for pid in ('demo', 'other'):
                        (ws.projects / pid).mkdir(parents=True)
                        for _ in range(2):
                            key, prepared = prepare_video_workflow(graph, pid, 'EP001', 'drama')
                            self.assertEqual(prepared['1'], graph['1'])
                            for index, node in enumerate(('2', '3'), 1):
                                dest = prepared[node]['inputs']['filename_prefix']
                                self.assertEqual(dest, f'{key.directory("drama")}/clip-{index:02d}')
                                paths.add(dest)
            self.assertEqual(len(paths), 16)
            self.assertEqual(graph['2']['inputs']['filename_prefix'], 'legacy')
            self.assertNotIn('filename_prefix', graph['3']['inputs'])

    def test_missing_project_and_incompatible_graphs_stop_before_submission(self):
        with tempfile.TemporaryDirectory() as tmp, bind_workspace(Path(tmp), 'YWxpY2U') as ws:
            with self.assertRaises(FileNotFoundError):
                prepare_video_workflow({}, 'missing', 'EP001', 'drama')
            (ws.projects / 'demo').mkdir(parents=True)
            for graph in ({}, {'1': None}, {'1': {'class_type':'VHS_VideoCombine','inputs':{'save_output':False}}},
                          {'1': {'class_type':'Unknown','inputs':{'filename_prefix':'old'}}}):
                with self.assertRaises(ValueError):
                    prepare_video_workflow(graph, 'demo', 'EP001', 'drama')
