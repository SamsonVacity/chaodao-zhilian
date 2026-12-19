const { test } = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const { AuthGuard } = require('@nestjs/passport');
const { GUARDS_METADATA, MODULE_METADATA, PATH_METADATA, METHOD_METADATA } = require('@nestjs/common/constants');
const { RequestMethod } = require('@nestjs/common');
const { AuthModule } = require('./src/auth/auth.module');
const { AccountActivityController } = require('./src/auth/account-activity.controller');

test('all activity routes share a JWT guard and are registered in AuthModule', () => {
  const controller = AccountActivityController;
  assert(Reflect.getMetadata(MODULE_METADATA.CONTROLLERS, AuthModule).includes(controller));
  assert(Reflect.getMetadata(GUARDS_METADATA, controller).includes(AuthGuard('jwt')));
  assert.equal(Reflect.getMetadata(PATH_METADATA, controller), 'auth');
  for (const [method, verb, path] of [
    ['history', RequestMethod.GET, 'login-history'],
    ['sessions', RequestMethod.GET, 'sessions'],
    ['revoke', RequestMethod.DELETE, 'sessions/:id'],
  ]) {
    assert.equal(Reflect.getMetadata(PATH_METADATA, controller.prototype[method]), path);
    assert.equal(Reflect.getMetadata(METHOD_METADATA, controller.prototype[method]), verb);
  }
});

test('controller uses only the guarded principal; revocation forwards the internal family to the blacklist', async () => {
  const user = { id: 'owner', sid: 'current' };
  const request = { user, query: { id: 'ignored' }, body: { userId: 'ignored' } };
  const seen = [];
  const controller = new AccountActivityController({
    history: (...args) => args,
    sessions: principal => principal,
    revoke: (principal, selector, invalidate) => {
      assert.equal(principal, user);
      assert.equal(selector, 'public');
      invalidate('internal');
      return { revoked: true };
    },
  }, { revokeFamily: id => seen.push(id) });
  assert.deepEqual(await controller.history(request, '2', '10'), [user, '2', '10']);
  assert.equal(await controller.sessions(request), user);
  assert.deepEqual(await controller.revoke(request, 'public'), { revoked: true });
  assert.deepEqual(seen, ['internal']);
});
