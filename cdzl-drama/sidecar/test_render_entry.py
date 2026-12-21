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


class EntryTests(unittest.TestCase):
    def test_submit_then_collect_via_scoped_http(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            accounts, templates = base / 'accounts', base / 'approved'
            service_key = secrets.token_urlsafe(32)
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(accounts, owner) as ws:
                    project = ws.projects / 'demo'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text('{}', encoding='utf8')
            with bind_workspace(accounts, 'YWxpY2U'):
                directory = Path(RenderKey.allocate('demo', 'EP001').directory('drama'))
                folder = templates / directory.relative_to('drama').parent
                folder.mkdir(parents=True)
                (folder / 'workflow.json').write_text(json.dumps({'1': {'class_type':'SaveVideo','inputs':{}}}))
            with patch.object(Handler, 'workspace_base', accounts), patch.object(Handler, 'workspace_service_key', service_key), \
                    patch.object(config, 'comfy_url', 'http://example.invalid'), patch.object(config, 'video_subdir_prefix', 'drama'), \
                    patch.object(Project, 'episodes', return_value=['EP001']), patch.object(RenderSubmission, '_request') as api, \
                    patch.dict(os.environ, DRAMA_APPROVED_RENDER_ROOT=''), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                threading.Thread(target=server.serve_forever, daemon=True).start()
                client = http.client.HTTPConnection('127.0.0.1', server.server_port, timeout=5)
                def post(route, body, status, owner='YWxpY2U'):
                    client.request('POST', '/api/renders/' + route, json.dumps(body), {
                        'Content-Type':'application/json', 'X-CDZL-Service-Key':service_key, 'X-CDZL-Owner':owner})
                    response = client.getresponse()
                    data = json.loads(response.read())
                    self.assertEqual(response.status, status)
                    return data
                def preflight(owner='YWxpY2U'):
                    client.request('GET', '/api/renders?projectId=demo&ep=EP001&includeJobs=1', headers={
                        'X-CDZL-Service-Key': service_key, 'X-CDZL-Owner': owner})
                    response = client.getresponse()
                    data = json.loads(response.read())
                    self.assertEqual(response.status, 200)
                    self.assertEqual(data['jobs'], [])
                    self.assertNotIn('workflow.json', str(data))
                    return data['templateStatus']

                try:
                    args = {'projectId':'demo','ep':'EP001','confirm':True}
                    self.assertEqual(preflight(), 'disabled')
                    post('submit', args, 503)
                    os.environ['DRAMA_APPROVED_RENDER_ROOT'] = str(templates)
                    self.assertEqual(preflight(), 'compatible')
                    self.assertEqual(preflight('Ym9i'), 'missing')
                    template = folder / 'workflow.json'
                    original = template.read_bytes()
                    template.write_text('{}', encoding='utf8')
                    self.assertEqual(preflight(), 'incompatible')
                    template.write_bytes(original)
                    api.assert_not_called()
                    post('submit', dict(args, confirm='true'), 400)
                    post('submit', dict(args, workflow={}), 400)
                    post('submit', args, 404, 'Ym9i')
                    api.assert_not_called()
                    api.return_value = {'prompt_id':'fixture'}
                    ack = post('submit', args, 202)
                    self.assertEqual(ack['state'], 'acknowledged')
                    post('submit', args, 409)
                    api.assert_called_once()
                    self.assertEqual(set(ack), {'state','taskId'})
                    path = api.call_args.args[1]['prompt']['1']['inputs']['filename_prefix']
                    folder, stem = path.rsplit('/', 1)
                    item = {'filename':stem + '_00001_.mp4', 'subfolder':folder,'type':'output'}
                    api.return_value = {'fixture':{'status':{'completed':True,'status_str':'success'},'outputs':{'1':{'videos':[item]}}}}
                    result = post('reconcile', {'projectId':'demo','ep':'EP001','taskId':ack['taskId']}, 200)
                    self.assertEqual(result['state'], 'registered')
                    self.assertEqual(result['items'][0]['taskId'], ack['taskId'])
                    self.assertEqual([c.args[0] for c in api.call_args_list], ['/prompt','/history/fixture'])
                finally:
                    client.close()
                    server.shutdown()
