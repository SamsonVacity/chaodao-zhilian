"""Exercise the actual Nest transport against an isolated Python contract handler."""
import json
import os
from pathlib import Path
import secrets
import subprocess
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from cdzl_drama.workspace_scope import authenticated_workspace, current_workspace


class TransportContract(unittest.TestCase):
    def test_json_and_stream_share_only_their_owners_files(self):
        key = secrets.token_urlsafe(32)
        with tempfile.TemporaryDirectory() as temp:
            base = Path(temp)

            class FixtureHandler(BaseHTTPRequestHandler):
                def log_message(self, *args):
                    pass

                def do_POST(self):
                    self.rfile.read(int(self.headers.get('Content-Length', 0)))
                    self.do_GET()

                def do_GET(self):
                    try:
                        with authenticated_workspace(base, self.headers, key):
                            folder = current_workspace().projects
                            folder.mkdir(parents=True, exist_ok=True)
                            item = folder / 'same-project.txt'
                            if self.path == '/write':
                                item.write_text(current_workspace().owner, encoding='utf8')
                            text = item.read_text(encoding='utf8') if item.exists() else None
                            body = json.dumps({'item': text}).encode()
                            if self.path == '/stream':
                                body = b'data: ' + body + b'\n\n'
                            self.send_response(200)
                            self.send_header('Content-Type', 'text/event-stream' if self.path == '/stream' else 'application/json')
                            self.send_header('Content-Length', str(len(body)))
                            self.end_headers()
                            self.wfile.write(body)
                    except PermissionError:
                        self.send_error(403)

            with ThreadingHTTPServer(('127.0.0.1', 0), FixtureHandler) as server:
                worker = threading.Thread(target=server.serve_forever, daemon=True)
                worker.start()
                try:
                    env = {k: os.environ[k] for k in ('PATH','SystemRoot','TEMP','TMP','PATHEXT') if k in os.environ}
                    env.update(DRAMA_SERVICE_KEY=key, DRAMA_BASE_URL=f'http://127.0.0.1:{server.server_port}',
                               TS_NODE_COMPILER_OPTIONS=json.dumps({'module':'CommonJS','moduleResolution':'node','experimentalDecorators':True,'emitDecoratorMetadata':True}))
                    script = r"""
const {DramaService} = require('./src/drama/drama.service');
const {EventEmitter} = require('node:events');
const assert = require('node:assert/strict');
(async()=>{
  const [a,b] = ['alice','bob'].map(id=>new DramaService({user:{id}}));
  await a.json('/write',{method:'POST',body:{}});
  assert.equal((await b.json('/read')).item,null);
  await b.json('/write',{method:'POST',body:{}});
  await Promise.all([[a,'alice'],[b,'bob']].map(async ([client,id])=>{
    assert.equal((await client.json('/read')).item,id);
    let body='';
    const res=Object.assign(new EventEmitter(),{status(){},setHeader(){},write(data){body+=data.toString()},end(){}});
    await client.streamSse(res,'/stream',{});
    assert.equal(JSON.parse(body.slice(6)).item,id);
  }));
})().catch(e=>{console.error(e.name);process.exitCode=1});
"""
                    subprocess.run(['node','-r','ts-node/register/transpile-only','-e',script],
                                   cwd=Path(__file__).resolve().parents[2] / 'cdzl-backend',
                                   env=env, timeout=25, check=True)
                    self.assertEqual(len(list(base.iterdir())), 2)
                finally:
                    server.shutdown()
                    worker.join(timeout=3)
