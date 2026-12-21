import tempfile
import unittest
from pathlib import Path
from cdzl_drama.workspace_scope import bind_workspace
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.render_result import collect_results


class RenderResultTests(unittest.TestCase):
    def test_writer_to_reader_round_trip_and_owner_boundary(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            template = {'1': {'class_type': 'SaveVideo', 'inputs': {}},
                        '2': {'class_type': 'VHS_VideoCombine', 'inputs': {'save_output': True}}}
            with bind_workspace(root, 'YWxpY2U') as ws:
                (ws.projects / 'project').mkdir(parents=True)
                key, graph = prepare_video_workflow(template, 'project', 'EP001', 'drama')
                def entry(node):
                    folder, stem = graph[node]['inputs']['filename_prefix'].rsplit('/', 1)
                    return {'filename': stem + '_00001_.mp4', 'type': 'output', 'subfolder': folder}
                a, b = entry('1'), entry('2')
                outputs = {'1': {'videos': [a], 'images': [a]}, '2': {'gifs': [b]}}
                results = collect_results(key, 'drama', graph, outputs)
                self.assertEqual([r.location('drama') for r in results], [a, b])
                self.assertNotIn(ws.root.name, str(results[0].public_record()))
                self.assertEqual(collect_results(key, 'drama', graph, {}), [])
                for mismatch in ({'subfolder': 'drama/EP001'}, {'type': 'temp'},
                                 {'filename': b['filename']}, {'filename': 'clip-01/other.mp4'}):
                    with self.assertRaises(ValueError):
                        collect_results(key, 'drama', graph, {'1': {'videos': [{**a, **mismatch}]}})
            with bind_workspace(root, 'Ym9i') as ws:
                (ws.projects / 'project').mkdir(parents=True)
                with self.assertRaises(ValueError):
                    collect_results(key, 'drama', graph, outputs)
