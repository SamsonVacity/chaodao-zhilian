const { test } = require('node:test');
const assert = require('node:assert/strict');
const { PermissionsService } = require('./src/permissions/permissions.service');

test('each service level enforces its own minimum without expanding ownership', async () => {
  const scope = { userId: 'fixture-a', serviceId: 'studio' };
  let grant = null;
  const service = new PermissionsService({findOne: async ({where}) => {
    assert.deepEqual({userId:where.userId, serviceId:where.serviceId}, scope);
    assert.equal(where.user.isActive, true);
    assert.equal(where.user.deletedAt.type, 'isNull');
    return grant;
  }});
  const check = level => service.check(scope.userId, scope.serviceId, level);
  for (const [level, allowed] of [['read', ['read']], ['write', ['read','write']], ['admin', ['read','write','admin']]]) {
    grant = {...scope, level};
    for (const required of ['read','write','admin']) {
      assert.deepEqual(await check(required), {hasAccess:allowed.includes(required),level});
    }
  }
  assert.equal((await check('unknown')).hasAccess, false);
  grant = {...scope, level:'read'};
  assert.equal((await check('write')).hasAccess, false);
  grant = null;
  assert.equal((await check('read')).hasAccess, false);
});
