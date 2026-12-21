import http.client
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path

from cdzl_drama.workspace_http import WorkspaceHTTPHandler
from cdzl_drama.workspace_scope import current_workspace


class WorkspaceHttpTests(unittest.TestCase):
    def test_keepalive_rebinds_per_request_and_rejects_missing_identity(self):
        with tempfile.TemporaryDirectory() as temp:
            key = secrets.token_urlsafe(32)
            observed = []

            class Handler(WorkspaceHTTPHandler):
                protocol_version = 'HTTP/1.1'
                workspace_base = Path(temp)
                workspace_service_key = key

                def log_message(self, *args):
                    pass

                def do_GET(self):
                    observed.append((self.client_address, current_workspace().owner))
                    self.send_response(204)
                    self.end_headers()

            with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                try:
                    for owner, status in [('YWxpY2U', 204), ('Ym9i', 204), (None, 403)]:
                        headers = {'X-CDZL-Service-Key': key}
                        if owner:
                            headers['X-CDZL-Owner'] = owner
                        client.request('GET', '/fixture', headers=headers)
                        response = client.getresponse()
                        response.read()
                        self.assertEqual(response.status, status)
                    self.assertEqual([owner for _, owner in observed], ['alice', 'bob'])
                    self.assertEqual(observed[0][0], observed[1][0])
                    Handler.workspace_service_key = ''
                    client.request('GET', '/fixture')
                    response = client.getresponse()
                    response.read()
                    self.assertEqual(response.status, 503)
                    self.assertEqual(len(observed), 2)
                finally:
                    client.close()
                    server.shutdown()
                    worker.join(timeout=3)
