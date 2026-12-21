"""Test the actual HTTP adapter against an isolated, ephemeral ComfyUI contract server."""
import json
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.output_key import RenderKey
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.render_dispatch import dispatch_episode, RenderBusy
from cdzl_drama.render_manifest import resolve_video
from cdzl_drama.workspace_scope import bind_workspace


class RenderLoopback(unittest.TestCase):
    def test_http_submission_resume_and_publish(self):
        calls = []
        received = {}

        class Renderer(BaseHTTPRequestHandler):
            def log_message(self, *args):
                pass

            def reply(self, body):
                data = json.dumps(body).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/json')
                self.send_header('Content-Length', str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            def do_POST(self):
                calls.append((self.command, self.path))
                received.update(json.loads(self.rfile.read(int(self.headers['Content-Length']))))
                self.reply({'prompt_id': 'local-fixture'})

            def do_GET(self):
                calls.append((self.command, self.path))
                if len(calls) == 2:
                    self.reply({})
                    return
                nodes = received['prompt']
                outputs = {}
                for node_id, node in nodes.items():
                    folder, stem = node['inputs']['filename_prefix'].rsplit('/', 1)
                    kind = 'videos' if node['class_type'] == 'SaveVideo' else 'gifs'
                    outputs[node_id] = {kind: [{'filename': stem + '_00001_.mp4',
                                               'subfolder': folder, 'type': 'output'}]}
                self.reply({'local-fixture': {'status': {'completed': True, 'status_str': 'success'},
                                              'outputs': outputs}})

        with tempfile.TemporaryDirectory() as tmp, patch.object(Project, 'episodes', return_value=['EP001']), \
                ThreadingHTTPServer(('127.0.0.1', 0), Renderer) as server, \
                patch.dict('os.environ', {'no_proxy': '127.0.0.1', 'NO_PROXY': '127.0.0.1'}):
            root = Path(tmp).resolve()
            accounts, approved = root / 'accounts', root / 'approved'
            base = f'http://127.0.0.1:{server.server_port}'
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            try:
                with bind_workspace(accounts, 'YWxpY2U') as ws:
                    folder = ws.projects / 'demo'
                    folder.mkdir(parents=True)
                    (folder / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                    relative = Path(RenderKey.allocate('demo', 'EP001').directory('drama')).relative_to('drama')
                    template = approved / relative.parent / 'workflow.json'
                    template.parent.mkdir(parents=True)
                    template.write_text(json.dumps({
                        '1': {'class_type': 'SaveVideo', 'inputs': {}},
                        '2': {'class_type': 'VHS_VideoCombine', 'inputs': {'save_output': True}},
                    }), encoding='utf8')
                    ack = dispatch_episode('demo', 'EP001', approved, 'drama', base)
                    self.assertEqual(ack['state'], 'acknowledged')
                    self.assertEqual(received['client_id'], ack['taskId'])
                    key = RenderKey('demo', 'EP001', ack['taskId'])
                    with self.assertRaises(RenderBusy):
                        dispatch_episode('demo', 'EP001', approved, 'drama', base)
                    self.assertEqual(RenderSubmission.resume(key, 'drama', base).collect()['state'], 'pending')
                with bind_workspace(accounts, 'YWxpY2U'):
                    result = RenderSubmission.resume(key, 'drama', base).collect()
                    self.assertEqual(result['state'], 'registered')
                    self.assertEqual(len(result['items']), 2)
                    for item in result['items']:
                        self.assertEqual(resolve_video(key, 'drama', item['name'])['subfolder'], key.directory('drama'))
                self.assertEqual(calls, [('POST', '/prompt'), ('GET', '/history/local-fixture'),
                                         ('GET', '/history/local-fixture')])
            finally:
                server.shutdown()
                thread.join(timeout=3)
