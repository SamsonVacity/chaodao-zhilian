const { test } = require('node:test');
const assert = require('node:assert/strict');
const { DramaService } = require('./src/drama/drama.service');
const { UnauthorizedException } = require('@nestjs/common');
const { EventEmitter } = require('node:events');

test('each guarded JSON and SSE request uses only its own principal', async t => {
  const seen = [];
  t.mock.method(globalThis, 'fetch', async (url, opts) => {
    const headers = new Headers(opts.headers);
    const owner = Buffer.from(headers.get('X-CDZL-Owner'), 'base64url').toString('utf8');
    seen.push([owner, opts.method, headers.get('accept'), headers.get('content-type'), opts.redirect]);
    return new Response('{}');
  });
  const req = { headers: { 'x-cdzl-owner': 'ignored' } };
  const alice = new DramaService(req);
  const bob = new DramaService({ user: { id: 'bob' } });
  await assert.rejects(alice.json('/projects'), UnauthorizedException);
  await assert.rejects(alice.streamSse({}, '/pipeline', {}), UnauthorizedException);
  assert.equal(seen.length, 0);
  req.user = { id: 'alice' };
  const res = Object.assign(new EventEmitter(), {status(){},setHeader(){},write(){},end(){}});
  await Promise.all([alice.json('/projects'),bob.json('/projects',{method:'POST',body:{}}),alice.streamSse(res,'/pipeline',{})]);
  assert.deepEqual(seen, [
    ['alice','GET',null,null,'error'],
    ['bob','POST',null,'application/json','error'],
    ['alice','POST','text/event-stream','application/json','error'],
  ]);
});
