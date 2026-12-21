"""Exercise the real HTTP state transitions using synthetic isolated projects only."""
import http.client
import json
import os
import secrets
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.config import config
from cdzl_drama.project import META_STEM, Project
from cdzl_drama.output_key import RenderKey
from cdzl_drama.render_adapter import RenderSubmission
from cdzl_drama.server import Handler
from cdzl_drama.workspace_scope import bind_workspace


class RetryHTTP(unittest.TestCase):
    def test_failure_allows_explicit_retry_but_missing_ack_blocks_after_restart(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            accounts, templates = root / 'accounts', root / 'templates'
            service_key = secrets.token_urlsafe(32)
            owner = 'YWxpY2U'
            with bind_workspace(accounts, owner) as ws:
                project = ws.projects / 'demo'
                project.mkdir(parents=True)
                (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
                directory = Path(RenderKey.allocate('demo', 'EP001').directory('drama'))
                folder = templates / directory.relative_to('drama').parent
                folder.mkdir(parents=True)
                (folder / 'workflow.json').write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}}}))
            with patch.object(Handler, 'workspace_base', accounts), patch.object(Handler, 'workspace_service_key', service_key), \
                    patch.object(config, 'comfy_url', 'http://example.invalid'), patch.object(config, 'video_subdir_prefix', 'drama'), \
                    patch.object(Project, 'episodes', return_value=['EP001']), patch.object(RenderSubmission, '_request') as api, \
                    patch.dict(os.environ, DRAMA_APPROVED_RENDER_ROOT=str(templates)):
                api.side_effect = [{'prompt_id':'first'}, {'first':{'status':{'status_str':'error'}}}, TimeoutError()]
                args = {'projectId':'demo','ep':'EP001','confirm':True}
                for phase in (1, 2):
                    with ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                        thread = threading.Thread(target=server.serve_forever, daemon=True)
                        thread.start()
                        client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                        def call(path, body=None, expected=200):
                            client.request('GET' if body is None else 'POST', '/api/renders'+path,
                                           None if body is None else json.dumps(body),
                                           {'Content-Type':'application/json','X-CDZL-Service-Key':service_key,'X-CDZL-Owner':owner})
                            response = client.getresponse()
                            data = json.loads(response.read())
                            self.assertEqual(response.status, expected)
                            return data
                        try:
                            if phase == 1:
                                first = call('/submit', args, 202)
                                call('/submit', args, 409)
                                check = {'projectId':'demo','ep':'EP001','taskId':first['taskId']}
                                self.assertEqual(call('/reconcile', check)['state'], 'failed')
                                self.assertEqual(call('?projectId=demo&ep=EP001&includeJobs=1')['jobs'], [])
                                self.assertEqual(api.call_count, 2)
                                uncertain = call('/submit', args, 202)
                                self.assertEqual(uncertain['state'], 'unconfirmed')
                            listing = call('?projectId=demo&ep=EP001&includeJobs=1')
                            self.assertEqual(listing['jobs'], [uncertain])
                            self.assertEqual(listing['items'], [])
                            call('/submit', args, 409)
                            self.assertEqual([c.args[0] for c in api.call_args_list], ['/prompt','/history/first','/prompt'])
                        finally:
                            client.close()
                            server.shutdown()
                            thread.join(timeout=3)
