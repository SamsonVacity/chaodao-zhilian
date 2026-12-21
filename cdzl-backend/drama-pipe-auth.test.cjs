const { test } = require('node:test');
const assert = require('node:assert/strict');
process.env.DRAMA_BASE_URL = 'http://127.0.0.1:8790';
process.env.DRAMA_SERVICE_KEY = 'k'.repeat(40);
require('reflect-metadata');
const { Module } = require('@nestjs/common');
const { NestFactory, ContextIdFactory } = require('@nestjs/core');
const { DramaService } = require('./src/drama/drama.service');

test('binary passthrough gets workspace headers only for the drama sidecar origin', async t => {
  class FixtureModule {}
  Module({ providers: [DramaService] })(FixtureModule);
  const app = await NestFactory.createApplicationContext(FixtureModule, { logger: false, abortOnError: false });
  t.after(() => app.close());
  const context = ContextIdFactory.create();
  app.registerRequestByContextId({ user: { id: 'alice' } }, context);
  const svc = await app.resolve(DramaService, context);

  const sidecar = svc.upstreamAuthHeaders(new URL('http://127.0.0.1:8790/api/scan/video?ep=EP001'));
  assert.equal(sidecar['X-CDZL-Service-Key'], 'k'.repeat(40));
  assert.equal(Buffer.from(sidecar['X-CDZL-Owner'], 'base64url').toString(), 'alice');

  // SPTP 等外部地址不得带上短剧服务密钥
  assert.deepEqual(svc.upstreamAuthHeaders(new URL('http://192.168.31.188:8791/sptp/x')), {});

  const saved = process.env.DRAMA_SERVICE_KEY;
  delete process.env.DRAMA_SERVICE_KEY;
  try {
    assert.throws(() => svc.upstreamAuthHeaders(new URL('http://127.0.0.1:8790/api/scan')), /短剧服务身份配置不可用/);
  } finally {
    process.env.DRAMA_SERVICE_KEY = saved;
  }
});
