"""Verify the production HTTP dashboard's root selection, not just its helper."""
import http.client
import json
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.server import Handler, scan
from cdzl_drama.config import config
from cdzl_drama.workspace_scope import bind_workspace


class PersonalScan(unittest.TestCase):
    def test_board_selects_only_own_root_and_never_scans_legacy_for_empty_account(self):
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp).resolve()
            legacy = base / 'legacy'
            (legacy / 'unassigned').mkdir(parents=True)
            accounts = base / 'accounts'
            key = secrets.token_urlsafe(32)
            roots = {}
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(accounts, owner) as workspace:
                    workspace.projects.mkdir(parents=True)
                    roots[owner] = workspace.projects

            with patch.object(config, 'data_root', legacy), patch.object(Handler, 'workspace_base', accounts), \
                    patch.object(Handler, 'workspace_service_key', key), \
                    patch.object(scan, 'scan_all', wraps=scan.scan_all) as scanner, \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                thread = threading.Thread(target=server.serve_forever, daemon=True)
                thread.start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                try:
                    for owner in (*roots, 'Y2Fyb2w'):
                        scanner.reset_mock()
                        client.request('GET', '/api/scan', headers={
                            'X-CDZL-Service-Key': key, 'X-CDZL-Owner': owner})
                        response = client.getresponse()
                        raw = response.read()
                        self.assertEqual(response.status, 200)
                        body = json.loads(raw)
                        self.assertEqual(body['projects'], [])
                        self.assertEqual(body['root'], 'projects')
                        self.assertEqual(body['root_exists'], owner in roots)
                        if owner in roots:
                            scanner.assert_called_once_with(root=roots[owner])
                        else:
                            scanner.assert_not_called()
                finally:
                    client.close()
                    server.shutdown()
                    thread.join(timeout=3)
