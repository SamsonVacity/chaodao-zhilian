from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import Mock

from cdzl_drama.render_routes import render_request
from cdzl_drama.render_manifest import record_outputs
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.workspace_scope import bind_workspace


class RenderDispatchTests(unittest.TestCase):
    def test_catalog_and_playback_bind_to_same_receipt(self):
        with TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            with bind_workspace(base, 'YWxpY2U') as workspace:
                (workspace.projects / 'demo').mkdir(parents=True)
                graph = {'1': {'class_type': 'SaveVideo', 'inputs': {}}}
                key, prepared = prepare_video_workflow(graph, 'demo', 'EP001', 'drama')
                name = 'clip-01_00001_.mp4'
                location = {'filename': name, 'subfolder': key.directory('drama'), 'type': 'output'}
                public = record_outputs(key, 'drama', prepared, {'1': {'videos': [location]}})
                query = {'projectId': ['demo'], 'ep': ['EP001']}
                handler = Mock()
                render_request(handler, query, 'drama')
                handler._json.assert_called_once_with({'items': public, 'unavailable': 0})
                query.update(taskId=[key.task_id], name=[name])
                for mode in ('0', '1'):
                    handler = Mock()
                    render_request(handler, dict(query, download=[mode]), 'drama', playback=True)
                    handler._stream_render.assert_called_once_with(location, mode == '1')
                for fields, status in [({'ep': ['EP001', 'EP002']}, 400), ({'taskId': []}, 400),
                                       ({'download': ['unknown']}, 400), ({'name': ['other.mp4']}, 404)]:
                    handler = Mock()
                    render_request(handler, {**query, **fields}, 'drama', playback=True)
                    handler._stream_render.assert_not_called()
                    self.assertEqual(handler._err.call_args.args[0], status)
            with bind_workspace(base, 'Ym9i') as workspace:
                (workspace.projects / 'demo').mkdir(parents=True)
                handler = Mock()
                render_request(handler, query, 'drama', playback=True)
                handler._stream_render.assert_not_called()
                self.assertEqual(handler._err.call_args.args[0], 404)
