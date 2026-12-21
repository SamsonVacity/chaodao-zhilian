"""Check the real HTTP boundary across account switches without external services."""
import http.client
import json
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.config import config
from cdzl_drama.project import META_STEM
from cdzl_drama.server import Handler
from cdzl_drama.workspace_scope import bind_workspace


class AccountSwitchDelivery(unittest.TestCase):
    def test_same_connection_rebinds_after_denied_request_and_keeps_legacy_private(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            accounts = root / 'accounts'
            legacy = root / 'legacy'
            key = secrets.token_urlsafe(32)
            actors = [('YWxpY2U', 'Owner A'), ('Ym9i', 'Owner B')]
            for header, title in actors:
                with bind_workspace(accounts, header) as ws:
                    folder = ws.projects / 'episode-demo'
                    folder.mkdir(parents=True)
                    (folder / (META_STEM + '.json')).write_text(json.dumps({'title': title}), encoding='utf8')
            legacy.mkdir()
            with patch.object(config, 'data_root', legacy), patch.object(Handler, 'workspace_base', accounts), \
                    patch.object(Handler, 'workspace_service_key', key), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                try:
                    for header, title in [*actors, *reversed(actors)]:
                        client.request('GET', '/api/projects', headers={
                            'X-CDZL-Service-Key': key, 'X-CDZL-Owner': header,
                        })
                        response = client.getresponse()
                        payload = json.loads(response.read())
                        self.assertEqual(response.status, 200)
                        self.assertIn('no-store', response.getheader('Cache-Control', ''))
                        self.assertEqual([p['title'] for p in payload['projects']], [title])
                    client.request('GET', '/api/projects')
                    denied = client.getresponse()
                    self.assertEqual(denied.status, 403)
                    self.assertNotIn(b'Owner A', denied.read())
                    client.request('GET', '/api/projects', headers={
                        'X-CDZL-Service-Key': key, 'X-CDZL-Owner': 'Y2Fyb2w',
                    })
                    fresh = client.getresponse()
                    self.assertEqual(fresh.status, 200)
                    self.assertEqual(json.loads(fresh.read())['projects'], [])
                    self.assertEqual(list(legacy.iterdir()), [])
                finally:
                    client.close()
                    server.shutdown()
                    worker.join(timeout=3)
