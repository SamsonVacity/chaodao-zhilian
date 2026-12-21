import http.client
import json
import secrets
import tempfile
import threading
import unittest
from email.message import Message
from http.server import ThreadingHTTPServer
from io import BytesIO
from pathlib import Path
from unittest.mock import patch
from urllib.parse import urlencode, parse_qs, urlsplit

from cdzl_drama.server import Handler
from cdzl_drama.config import config
from cdzl_drama.render_manifest import record_outputs
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.workspace_scope import bind_workspace


class RenderHTTP(unittest.TestCase):
    def test_receipt_playback_range_and_download(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            key = secrets.token_urlsafe(32)
            alice, bob = 'YWxpY2U', 'Ym9i'
            for owner in (alice, bob):
                with bind_workspace(base, owner) as ws:
                    (ws.projects / 'demo').mkdir(parents=True)
            with bind_workspace(base, alice):
                task, graph = prepare_video_workflow({'1': {'class_type': 'SaveVideo', 'inputs': {}}}, 'demo', 'EP001', 'drama')
                name = 'clip-01_00001_.mp4'
                directory = task.directory('drama')
                item = {'filename': name, 'subfolder': directory, 'type': 'output'}
                records = record_outputs(task, 'drama', graph, {'1': {'videos': [item]}})

            def view(request, timeout):
                self.assertEqual(parse_qs(urlsplit(request.full_url).query)['subfolder'], [directory])
                partial = request.get_header('Range') == 'bytes=1-2'
                response = BytesIO(b'bc' if partial else b'abcd')
                response.status = 206 if partial else 200
                response.headers = Message()
                response.headers['Content-Length'] = '2' if partial else '4'
                if partial:
                    response.headers['Content-Range'] = 'bytes 1-2/4'
                return response

            with patch.object(config, 'comfy_url', 'http://example.invalid'), \
                    patch.object(config, 'video_subdir_prefix', 'drama'), \
                    patch.object(Handler, 'workspace_base', base), patch.object(Handler, 'workspace_service_key', key), \
                    patch('cdzl_drama.server.urllib.request.urlopen', side_effect=view) as upstream, \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=4)
                def get(path, owner=alice, **extra):
                    client.request('GET', path, headers={'X-CDZL-Owner': owner, 'X-CDZL-Service-Key': key, **extra})
                    response = client.getresponse()
                    return response, response.read()
                try:
                    params = 'projectId=demo&ep=EP001'
                    self.assertEqual(json.loads(get('/api/renders?' + params)[1])['items'], records)
                    url = '/api/renders/video?' + params + '&' + urlencode({'taskId': task.task_id, 'name': name})
                    self.assertEqual(get(url, bob)[0].status, 404)
                    self.assertEqual(get(url + '&ep=')[0].status, 400)
                    upstream.assert_not_called()
                    response, data = get(url, Range='bytes=1-2')
                    self.assertEqual((response.status, data), (206, b'bc'))
                    self.assertEqual(response.getheader('Content-Range'), 'bytes 1-2/4')
                    self.assertIsNone(response.getheader('Content-Disposition'))
                    response, data = get(url + '&download=1')
                    self.assertEqual((response.status, data), (200, b'abcd'))
                    self.assertEqual(response.getheader('Content-Disposition'), f'attachment; filename="{name}"')
                    self.assertIn('no-store', response.getheader('Cache-Control'))
                    self.assertEqual(upstream.call_count, 2)
                finally:
                    client.close()
                    server.shutdown()
