"""Loopback-only regression: Nest request scope -> real sidecar -> temporary files."""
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
from cdzl_drama.project import META_STEM
from cdzl_drama.server import Handler
from cdzl_drama.workspace_scope import bind_workspace


class OwnerIntegration(unittest.TestCase):
    def test_real_transport_and_routes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp).resolve()
            accounts = root / 'accounts'
            legacy = root / 'legacy'
            for owner, title in [('YWxpY2U', 'Alice'), ('Ym9i', 'Bob')]:
                with bind_workspace(accounts, owner) as ws:
                    project = ws.projects / 'same'
                    project.mkdir(parents=True)
                    (project / (META_STEM + '.json')).write_text(json.dumps({'title': title}), encoding='utf8')
            old = legacy / 'unassigned'
            old.mkdir(parents=True)
            metadata = old / (META_STEM + '.json')
            metadata.write_text('{}', encoding='utf8')
            key = secrets.token_urlsafe(32)
            with patch.object(config, 'data_root', legacy), patch.object(Handler, 'workspace_base', accounts), \
                    patch.object(Handler, 'workspace_service_key', key), \
                    ThreadingHTTPServer(('127.0.0.1', 0), Handler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                try:
                    env = {k: os.environ[k] for k in ('PATH','SystemRoot','TEMP','TMP','PATHEXT') if k in os.environ}
                    env.update(DRAMA_SERVICE_KEY=key, DRAMA_BASE_URL=f'http://127.0.0.1:{server.server_port}',
                               TS_NODE_COMPILER_OPTIONS=json.dumps({'module':'CommonJS','moduleResolution':'node','experimentalDecorators':True,'emitDecoratorMetadata':True}))
                    script = r"""
require('reflect-metadata');
const {Module} = require('@nestjs/common');
const {NestFactory, ContextIdFactory} = require('@nestjs/core');
const {DramaService} = require('./src/drama/drama.service');
const assert = require('node:assert/strict');
(async()=>{
  class TestModule {}
  Module({providers:[DramaService]})(TestModule);
  const app=await NestFactory.createApplicationContext(TestModule,{logger:false,abortOnError:false});
  try {
    const clients=await Promise.all(['alice','bob','carol'].map(id=>{
      const context=ContextIdFactory.create();
      app.registerRequestByContextId({user:{id}},context);
      return app.resolve(DramaService,context);
    }));
    const titles=async client=>(await client.json('/api/projects')).projects.map(p=>p.title);
    const trash=async client=>(await client.json('/api/trash')).trash.length;
    assert.deepEqual(await Promise.all(clients.map(titles)),[['Alice'],['Bob'],[]]);
    const [alice,bob,carol]=clients;
    await assert.rejects(bob.json('/api/projects/same',{method:'DELETE',body:{confirm:false}}),{status:400});
    assert.deepEqual(await titles(bob),['Bob']);
    await bob.json('/api/projects/same',{method:'DELETE',body:{confirm:true}});
    assert.deepEqual(await Promise.all(clients.map(titles)),[['Alice'],[],[]]);
    assert.deepEqual(await Promise.all(clients.map(trash)),[0,1,0]);
    assert.deepEqual((await carol.json('/api/scan')).projects,[]);
    assert.equal((await alice.json('/api/trash')).trash.length,0);
  } finally { await app.close(); }
})().catch(e=>{console.error(e.name, e.status || e.code);process.exitCode=1});
"""
                    subprocess.run(['node','-r','ts-node/register/transpile-only','-e',script],
                                   cwd=Path(__file__).resolve().parents[2] / 'cdzl-backend',
                                   env=env, timeout=25, check=True)
                    self.assertEqual(metadata.read_text(encoding='utf8'), '{}')
                finally:
                    server.shutdown()
                    worker.join(timeout=3)
