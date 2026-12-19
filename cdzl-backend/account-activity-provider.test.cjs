const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { MODULE_METADATA } = require('@nestjs/common/constants');
const { Module } = require('@nestjs/common');
const { NestFactory } = require('@nestjs/core');
const { DataSource } = require('typeorm');
const { AccountActivity } = require('./src/auth/account-activity');
const { AccountActivityReader } = require('./src/auth/account-activity-reader');
const { AuthModule } = require('./src/auth/auth.module');

test('Nest resolves both activity factories against an isolated DataSource without booting AuthModule', async () => {
  const factories = Reflect.getMetadata(MODULE_METADATA.PROVIDERS, AuthModule)
    .filter(p => p.provide === AccountActivity || p.provide === AccountActivityReader);
  assert.equal(factories.length, 2);
  const queries = [];
  const db = { query: async (sql, params) => { queries.push(params); return []; } };
  class FixtureModule {}
  Module({ providers: [{ provide: DataSource, useValue: db }, ...factories] })(FixtureModule);
  const app = await NestFactory.createApplicationContext(FixtureModule, { logger: false, abortOnError: false });
  try {
    assert.deepEqual(queries, []);
    const reader = app.get(AccountActivityReader);
    assert.deepEqual(await reader.history({ id: 'fixture' }), { page: 1, limit: 20, hasMore: false, items: [] });
    assert.deepEqual(await reader.sessions({ id: 'fixture' }), { canRevoke: false, items: [] });
    assert.deepEqual(queries, [['fixture', 21, 0], ['fixture', null]]);
  } finally { await app.close(); }
});
