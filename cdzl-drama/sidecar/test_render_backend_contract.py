"""Nest transport to the actual render handler, with synthetic receipt and media."""
import json
import os
import secrets
import subprocess
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch

from cdzl_drama.config import config
from cdzl_drama.render_manifest import record_outputs
from cdzl_drama.render_workflow import prepare_video_workflow
from cdzl_drama.server import Handler
from cdzl_drama.workspace_scope import bind_workspace


class RenderBackendContract(unittest.TestCase):
    def test_authenticated_catalog_to_stream(self):
        with tempfile.TemporaryDirectory() as tmp:
            base = Path(tmp).resolve()
            key = secrets.token_urlsafe(32)
            for owner in ('YWxpY2U', 'Ym9i'):
                with bind_workspace(base, owner) as ws:
                    (ws.projects / 'demo').mkdir(parents=True)
            with bind_workspace(base, 'YWxpY2U'):
                task, graph = prepare_video_workflow({'1': {'class_type': 'SaveVideo', 'inputs': {}}}, 'demo', 'EP001', 'drama')
                location = {'filename': 'clip-01_00001_.mp4', 'subfolder': task.directory('drama'), 'type': 'output'}
                record_outputs(task, 'drama', graph, {'1': {'videos': [location]}})

            def send_fixture(handler, requested, download):
                if requested != location:
                    return handler._err(404, 'wrong location')
                handler._bytes(b'attachment' if download else b'preview', 'video/mp4')

            with patch.object(config, 'video_subdir_prefix', 'drama'), \
                    patch.object(Handler, 'workspace_base', base), patch.object(Handler, 'workspace_service_key', key), \
                    patch.object(Handler, '_stream_render', send_fixture), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                try:
                    env = {k: os.environ[k] for k in ('PATH','SystemRoot','TEMP','TMP','PATHEXT') if k in os.environ}
                    env.update(DRAMA_SERVICE_KEY=key, DRAMA_BASE_URL=f'http://127.0.0.1:{server.server_port}',
                               TS_NODE_COMPILER_OPTIONS=json.dumps({'module':'CommonJS','moduleResolution':'node','experimentalDecorators':True,'emitDecoratorMetadata':True}))
                    script = r"""
const {DramaService} = require('./src/drama/drama.service');
const assert = require('node:assert/strict');
(async()=>{
  const [alice,bob] = ['alice','bob'].map(id=>new DramaService({user:{id}}));
  const query = {projectId:'demo',ep:'EP001'};
  const [a,b] = await Promise.all([alice,bob].map(client=>client.json('/api/renders',{query})));
  assert.equal(a.items.length,1);
  assert.deepEqual(b.items,[]);
  const {taskId,name} = a.items[0];
  const url=new URL('/api/renders/video',process.env.DRAMA_BASE_URL);
  for (const download of ['0','1']) {
    url.search = new URLSearchParams({...query,taskId,name,download});
    const response=await fetch(url,{headers:alice.upstreamAuthHeaders(url),redirect:'error'});
    assert.equal(response.status,200);
    assert.equal(await response.text(),download==='1'?'attachment':'preview');
    const denied=await fetch(url,{headers:bob.upstreamAuthHeaders(url),redirect:'error'});
    assert.equal(denied.status,404);
    await denied.arrayBuffer();
  }
})().catch(e=>{console.error(e.name,e.status||e.code);process.exitCode=1});
"""
                    subprocess.run(['node','-r','ts-node/register/transpile-only','-e',script],
                                   cwd=Path(__file__).resolve().parents[2] / 'cdzl-backend',
                                   env=env, timeout=25, check=True)
                finally:
                    server.shutdown()
                    worker.join(timeout=3)
