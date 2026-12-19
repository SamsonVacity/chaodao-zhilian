// Isolated query-contract tests, no application startup or database connection.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AccountActivity } = require('./src/auth/account-activity');
function fixture(rows = []) {
  const calls = [];
  const db = {
    query: async (sql, args) => { calls.push([sql, args]); return rows; },
    transaction: async fn => fn(db),
  };
  return { calls, activity: new AccountActivity(db) };
}

test('login and failure store only bounded metadata, with distinct session selector', async () => {
  const { activity, calls } = fixture();
  const context = { method: 'mfa', ip: '192.0.2.5', userAgent: 'Android Chrome/123 custom-private' };
  await activity.start('owner', 'family', new Date(), context);
  await activity.failure('owner', { ...context, ip: 'not an address' });
  assert.equal(calls.length, 3);
  assert.notEqual(calls[0][1][0], 'family');
  assert.deepEqual(calls[1][1].slice(1), ['owner','success','mfa','Chrome','Android','192.0.2.5']);
  assert.deepEqual(calls[2][1].slice(1), ['owner','failure','mfa','Chrome','Android',null]);
  assert.doesNotMatch(JSON.stringify(calls), /custom-private/);
});

test('history scopes owner before pagination, stable tie breaker, no extra row', async () => {
  const { activity, calls } = fixture([{id:1},{id:2},{id:3}]);
  assert.deepEqual(await activity.history('owner', 3, 2), {items:[{id:1},{id:2}],page:3,limit:2,hasMore:true});
  assert.match(calls[0][0], /WHERE user_id = \$1\s+ORDER BY occurred_at DESC, id DESC/);
  assert.deepEqual(calls[0][1], ['owner',3,4]);
  for (const args of [[0,1],[1,51],[1,-1],[1.5,5],[Infinity,5]]) await assert.rejects(activity.history('owner', ...args), RangeError);
  assert.equal(calls.length,1);
});

test('session projection hides family, revocation requires active self and other owned row', async () => {
  const {activity,calls}=fixture();
  await activity.sessions('owner','self');
  assert.match(calls[0][0], /WHERE user_id = \$1 AND revoked_at IS NULL/);
  assert.doesNotMatch(calls[0][0], /SELECT \*|SELECT family_id|, family_id,/);
  assert.equal(await activity.revokeOther('owner','','target'), null);
  assert.equal(calls.length,1);
  assert.equal(await activity.revokeOther('owner','self','target'),null);
  assert.deepEqual(calls[1][1],['owner','target','self']);
  assert.match(calls[1][0], /target.user_id = \$1 AND target.id = \$2 AND target.family_id <> \$3/);
  assert.match(calls[1][0], /self.user_id = \$1 AND self.family_id = \$3/);
});

test('state distinguishes unknown family, active and inactive for this owner', async () => {
  for (const [rows, expected] of [[[], 'missing'], [[{active:true}], 'active'], [[{active:false}], 'inactive'], [[{active:null}], 'inactive']]) {
    const {activity, calls} = fixture(rows);
    assert.equal(await activity.state('owner', 'family'), expected);
    assert.deepEqual(calls[0][1], ['owner','family']);
    assert.match(calls[0][0], /revoked_at IS NULL AND expires_at > CURRENT_TIMESTAMP/);
    assert.match(calls[0][0], /user_id = \$1 AND family_id = \$2/);
  }
});

test('rotation only extends a live owned row, with no fallback insert or login event', async () => {
  const expiry = new Date('2030-01-01T00:00:00Z');
  for (const rows of [[], [{ok:1}]]) {
    const {activity,calls} = fixture(rows);
    assert.equal(await activity.renew('owner','family',expiry), rows.length === 1);
    assert.equal(calls.length,1);
    assert.deepEqual(calls[0][1],['owner','family',expiry]);
    assert.match(calls[0][0], /user_id = \$1 AND family_id = \$2 AND revoked_at IS NULL\s+AND expires_at > CURRENT_TIMESTAMP/);
    assert.doesNotMatch(calls[0][0], /INSERT|revoked_at\s*=|account_login_events/i);
  }
});

test('logout only timestamps the matching non-revoked family', async () => {
  const {activity,calls} = fixture();
  await activity.end('owner','family');
  assert.deepEqual(calls[0][1],['owner','family']);
  assert.match(calls[0][0], /SET revoked_at = CURRENT_TIMESTAMP\s+WHERE user_id = \$1 AND family_id = \$2 AND revoked_at IS NULL/);
});
