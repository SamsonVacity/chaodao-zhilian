import http.client
import json
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.server import Handler, _trash_list
from cdzl_drama.workspace_scope import bind_workspace


class PersonalHTTP(unittest.TestCase):
    def test_production_handler_authorization_and_scoped_scan(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)
            key = secrets.token_urlsafe(32)
            with bind_workspace(base, 'YWxpY2U') as alice:
                (alice.projects / 'fixture').mkdir(parents=True)
                (alice.trash / 'deleted').mkdir(parents=True)
            with bind_workspace(base, 'Ym9i') as bob:
                bob.projects.mkdir(parents=True)

            # Exercise the actual handler's inherited request lifecycle and storage helpers.
            def inspect_fixture(handler):
                try:
                    handler._scan_dir('fixture')
                    visible = True
                except FileNotFoundError:
                    visible = False
                handler._json({'visible': visible, 'trash': _trash_list()})

            with patch.object(Handler, 'workspace_base', base), \
                    patch.object(Handler, 'workspace_service_key', key), \
                    patch.object(Handler, 'do_GET', inspect_fixture), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=4)
                try:
                    for owner, expected in [('YWxpY2U', True), ('Ym9i', False)]:
                        client.request('GET', '/fixture', headers={
                            'X-CDZL-Service-Key': key, 'X-CDZL-Owner': owner})
                        response = client.getresponse()
                        self.assertEqual(response.status, 200)
                        data = json.loads(response.read())
                        self.assertEqual(data['visible'], expected)
                        self.assertEqual(len(data['trash']), int(expected))
                        self.assertNotIn(str(base), str(data))
                    client.request('GET', '/fixture')
                    response = client.getresponse()
                    response.read()
                    self.assertEqual(response.status, 403)
                finally:
                    client.close()
                    server.shutdown()
                    thread.join(timeout=3)
