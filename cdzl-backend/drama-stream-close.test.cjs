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
