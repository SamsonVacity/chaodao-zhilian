const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.DRAMA_BASE_URL = 'http://127.0.0.1:8790';
process.env.DRAMA_SERVICE_KEY = require('node:crypto').randomUUID();
require('reflect-metadata');
const { Module, UnauthorizedException } = require('@nestjs/common');
const { NestFactory, ContextIdFactory } = require('@nestjs/core');
const { DramaService } = require('./src/drama/drama.service');

test('Nest resolves separate drama clients and reads the post-guard identity for each request', async t => {
  class FixtureModule {}
  Module({ providers: [DramaService] })(FixtureModule);
  const app = await NestFactory.createApplicationContext(FixtureModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  const requests = Array.from({length: 12}, (_, index) => ({index}));
  const clients = await Promise.all(requests.map(async req => {
    const context = ContextIdFactory.create();
    app.registerRequestByContextId(req, context);
    return app.resolve(DramaService, context);
  }));
  assert.equal(new Set(clients).size, requests.length);
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls++;
    const owner = new Headers(options.headers).get('X-CDZL-Owner');
    assert.ok(owner);
    await new Promise(resolve => setImmediate(resolve));
    return Response.json({ owner: Buffer.from(owner, 'base64url').toString('utf8') });
  });
  await assert.rejects(clients[0].json('/projects'), UnauthorizedException);
  assert.equal(calls, 0);
  requests.forEach(req => { req.user = { id: `fixture-${req.index}` }; });
  const results = await Promise.all(clients.map(client => client.json('/projects')));
  assert.equal(calls, requests.length);
  results.forEach((result, i) => assert.equal(result.owner, requests[i].user.id));
});
