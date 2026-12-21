const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {once} = require('node:events');
const express = require('express');
const {DramaController} = require('./src/drama/drama.controller');

async function listen(t, listener) {
  const server = http.createServer(listener);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  return `http://127.0.0.1:${server.address().port}`;
}

test('closing a preview cancels the upstream transfer without waiting for timeout', {timeout:5000}, async t => {
  let closed;
  const upstreamClosed = new Promise(resolve => { closed = resolve; });
  const base = await listen(t, (req,res) => {
    res.once('close', () => closed(res.writableFinished));
    res.writeHead(206, {'Content-Length':'5000','Content-Type':'video/mp4'});
    res.write('fixture');
  });
  const controller = new DramaController({base, upstreamAuthHeaders:()=>({})}, {});
  const app = express();
  app.get('/preview', (req,res)=>controller.renderVideo(req,res,{
    projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef',name:'clip-01_00001_.mp4',
  }));
  const address = await listen(t,app);
  const client = http.get(address+'/preview');
  const [response] = await once(client,'response');
  assert.equal(response.statusCode,206);
  const [chunk] = await once(response,'data');
  assert.equal(chunk.toString(),'fixture');
  response.destroy();
  assert.equal(await upstreamClosed,false);
});

test('HTTPS media uses TLS and never downgrades a scoped request to HTTP', t => {
  const https = require('node:https');
  const {EventEmitter} = require('node:events');
  const calls = [];
  t.mock.method(http, 'request', () => assert.fail('unexpected plain HTTP transport'));
  t.mock.method(https, 'request', options => {
    calls.push(options);
    return Object.assign(new EventEmitter(), {setTimeout() {}, end() {}});
  });
  for (const port of ['', ':9443']) {
    const base = `https://fixture.invalid${port}`;
    const controller = new DramaController({base, upstreamAuthHeaders: url => {
      assert.equal(url.origin, base);
      return {'X-CDZL-Owner':'fixture'};
    }}, {});
    controller.renderVideo({headers:{range:'bytes=4-7'}}, new EventEmitter(), {
      projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef',name:'clip-01_00001_.mp4',
    });
  }
  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map(c=>c.port), [undefined,'9443']);
  for (const call of calls) {
    assert.equal(call.protocol, 'https:');
    assert.equal(call.hostname, 'fixture.invalid');
    assert.equal(call.headers.range, 'bytes=4-7');
    assert.equal(call.headers['X-CDZL-Owner'], 'fixture');
    assert.notEqual(call.rejectUnauthorized, false);
  }
});

test('a transport error after headers must not finalize a truncated stream as successful', t => {
  const {EventEmitter} = require('node:events');
  const upstream = Object.assign(new EventEmitter(), {setTimeout() {}, end() {}});
  t.mock.method(http, 'request', () => upstream);
  const controller = new DramaController({base:'http://fixture.invalid', upstreamAuthHeaders:()=>({})}, {});
  const res = Object.assign(new EventEmitter(), {
    headersSent: true, writableEnded: false, destroyed: false,
    end: () => assert.fail('truncated response was finalized'),
    destroy() { this.destroyed = true; },
  });
  controller.renderVideo({headers:{}},res,{
    projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef',name:'clip-01_00001_.mp4',
  });
  upstream.emit('error', new Error('interrupted'));
  assert.equal(res.destroyed,true);
});

test('a broken unknown-length video is reported as incomplete to a real HTTP client', {timeout:5000}, async t => {
  let source;
  const base = await listen(t, (req,res) => {
    source = res;
    res.writeHead(200, {'Content-Type':'video/mp4'});
    res.write('partial');
  });
  const controller = new DramaController({base, upstreamAuthHeaders:()=>({})}, {});
  const app = express();
  app.get('/preview', (req,res)=>controller.renderVideo(req,res,{
    projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef',name:'clip-01_00001_.mp4',
  }));
  const address = await listen(t,app);
  const [response] = await once(http.get(address+'/preview'),'response');
  const [chunk] = await once(response,'data');
  assert.equal(chunk.toString(),'partial');
  const closed = new Promise(resolve => response.once('close',resolve));
  response.on('error',()=>{});
  source.destroy();
  await closed;
  assert.equal(response.complete,false);
  assert.equal(response.aborted,true);
});

test('a closing upstream does not prevent reuse of the browser connection for another range', {timeout:5000}, async t => {
  const base = await listen(t, (req,res) => {
    const first = req.headers.range === 'bytes=0-1';
    res.writeHead(206, {
      'Connection':'close, X-Fixture-Hop', 'X-Fixture-Hop':'local',
      'Content-Type':'video/mp4', 'Content-Length':'2', 'Cache-Control':'private, no-store',
      'Content-Range': first ? 'bytes 0-1/4' : 'bytes 2-3/4',
    });
    res.end(first ? 'ab' : 'cd');
  });
  const controller = new DramaController({base, upstreamAuthHeaders:()=>({})}, {});
  const app = express();
  const sockets = new Set();
  app.get('/preview', (req,res)=>{
    sockets.add(req.socket);
    controller.renderVideo(req,res,{
      projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef',name:'clip-01_00001_.mp4',
    });
  });
  const address = await listen(t,app);
  const agent = new http.Agent({keepAlive:true,maxSockets:1});
  t.after(()=>agent.destroy());
  for (const [range,expected] of [['0-1','ab'],['2-3','cd']]) {
    const req = http.get(address+'/preview',{agent,headers:{Range:`bytes=${range}`}});
    const [res] = await once(req,'response');
    let body='';
    for await (const chunk of res) body+=chunk;
    assert.equal(body,expected);
    assert.equal(res.statusCode,206);
    assert.equal(res.headers['content-range'],`bytes ${range}/4`);
    assert.equal(res.headers['cache-control'],'private, no-store');
    assert.equal(res.headers['x-fixture-hop'],undefined);
    assert.equal(res.complete,true);
  }
  assert.equal(sockets.size,1);
});
