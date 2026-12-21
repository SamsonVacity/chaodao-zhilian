"""Exercise real project routes with only disposable workspace data."""
import http.client
import json
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.server import Handler
from cdzl_drama.config import config
from cdzl_drama.project import META_STEM
from cdzl_drama.workspace_scope import bind_workspace


class PersonalRoutes(unittest.TestCase):
    def test_real_project_routes(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            legacy = base / 'legacy'
            legacy.mkdir()
            accounts = base / 'accounts'
            key = secrets.token_urlsafe(32)
            alice, bob = 'YWxpY2U', 'Ym9i'
            for owner, title in ((alice, 'A'), (bob, 'B')):
                with bind_workspace(accounts, owner) as workspace:
                    project = workspace.projects / 'fixture'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text(json.dumps({'title': title}), encoding='utf8')
            with patch.object(config, 'data_root', legacy), patch.object(Handler, 'workspace_base', accounts), \
                    patch.object(Handler, 'workspace_service_key', key), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)

                def call(owner, path, method='GET', payload=None, expected=200):
                    headers = {'X-CDZL-Service-Key': key, 'X-CDZL-Owner': owner, 'Content-Type': 'application/json'}
                    content = json.dumps(payload) if payload is not None else None
                    client.request(method, path, body=content, headers=headers)
                    response = client.getresponse()
                    body = response.read()
                    self.assertEqual(response.status, expected, (method, path, response.status))
                    return json.loads(body)

                def titles(owner):
                    return [item['title'] for item in call(owner, '/api/projects')['projects']]

                try:
                    self.assertEqual(titles(alice), ['A'])
                    self.assertEqual(titles(bob), ['B'])
                    call(bob, '/api/projects/fixture', 'DELETE', expected=400)
                    self.assertEqual(titles(bob), ['B'])
                    self.assertEqual(call(bob, '/api/trash')['trash'], [])
                    call(bob, '/api/projects/fixture', 'DELETE', {'confirm': True})
                    self.assertEqual(titles(bob), [])
                    self.assertEqual(titles(alice), ['A'])
                    self.assertEqual(call(alice, '/api/trash')['trash'], [])
                    self.assertEqual(len(call(bob, '/api/trash')['trash']), 1)
                finally:
                    client.close()
                    server.shutdown()
                    worker.join(timeout=3)
