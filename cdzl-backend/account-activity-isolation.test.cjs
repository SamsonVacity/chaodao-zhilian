// Run with node --experimental-sqlite -r ts-node/register/transpile-only --test account-activity-isolation.test.cjs
// SQL semantics check on disposable in-memory rows only. PostgreSQL integration is separate.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {DatabaseSync} = require('node:sqlite');
const {AccountActivity} = require('./src/auth/account-activity');
const {AccountActivity1797680000000} = require('./src/migrations/1797680000000-AccountActivity');

async function isolated(t) {
  const db = new DatabaseSync(':memory:');
  t.after(() => db.close());
  db.function('GREATEST', (a,b) => a > b ? a : b);
  const port = {
    async query(text, args = []) {
      // SQLite supports RETURNING directly but not a modifying CTE.
      let sql = text.trim().replace(/::(?:uuid|timestamptz)/g, '')
        .replace(/^WITH (?:renewed|revoked) AS \(([\s\S]+)\) SELECT (?:1|family_id) FROM (?:renewed|revoked)$/, '$1')
        .replace('RETURNING target.family_id','RETURNING family_id');
      const values = [];
      sql = sql.replace(/\$(\d+)/g, (_, n) => {
        const value = args[Number(n)-1];
        values.push(value instanceof Date ? value.toISOString().replace('T',' ').slice(0,19) : value);
        return '?';
      });
      return db.prepare(sql).all(...values).map(row => 'active' in row ? {...row,active:!!row.active} : row);
    },
    async transaction(fn) {
      db.exec('BEGIN');
      try { await fn(port); db.exec('COMMIT'); }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  await new AccountActivity1797680000000().up(port);
  return {activity:new AccountActivity(port), db};
}
const future = new Date('2099-01-01T00:00:00Z');
const context = {method:'password',userAgent:'Chrome/120',ip:'192.0.2.3'};

test('a second owner cannot read or revoke the first owner’s sessions, even with a known public id', async t => {
  const {activity:a} = await isolated(t);
  await a.start('alice','alice-first',future,context);
  await a.start('alice','alice-other',future,context);
  await a.start('bob','bob-first',future,context);
  const [self,other] = await a.sessions('alice','alice-first');
  assert.equal(Number(self.current),1);
  assert.equal(Number(other.current),0);
  assert.deepEqual(Object.keys(other).sort(), ['id','browser','os','ip','createdAt','lastSeenAt','expiresAt','current'].sort());
  assert.equal((await a.sessions('bob','bob-first')).length,1);
  assert.equal(await a.revokeOther('bob','bob-first',other.id),null);
  assert.equal(await a.revokeOther('alice','bob-first',other.id),null);
  assert.equal(await a.revokeOther('alice','alice-first',self.id),null);
  assert.equal(await a.state('alice','alice-other'),'active');
  assert.equal(await a.revokeOther('alice','alice-first',other.id),'alice-other');
  assert.equal(await a.revokeOther('alice','alice-first',other.id),null);
  assert.equal(await a.renew('alice','alice-other',future),false);
  assert.equal(await a.state('alice','alice-other'),'inactive');
  assert.equal(await a.state('bob','alice-other'),'missing');
  assert.equal(await a.renew('alice','alice-first',future),true);
  await a.end('bob','alice-first');
  assert.equal(await a.state('alice','alice-first'),'active');
  await a.end('alice','alice-first');
  assert.equal((await a.sessions('alice','alice-first')).length,0);
});

test('history is partitioned before pagination, including timestamp ties; registration has no synthetic history', async t => {
  const {activity:a} = await isolated(t);
  await a.start('alice','registered',future);
  assert.equal((await a.history('alice',1,2)).items.length,0);
  for(let i=0;i<5;i++) {
    await a.failure('alice',context);
    await a.failure('bob',{method:'mfa',ip:'192.0.2.4'});
  }
  const pages = await Promise.all([1,2,3].map(n=>a.history('alice',n,2)));
  assert.deepEqual(pages.map(p=>p.hasMore),[true,true,false]);
  const items = pages.flatMap(p=>p.items);
  assert.equal(items.length,5);
  assert.equal(new Set(items.map(row=>row.id)).size,5);
  assert(items.every(row=>row.ip===context.ip && row.method==='password' && row.result==='failure'));
});

test('failure to write login event rolls back the matching session', async t => {
  const {activity:a,db} = await isolated(t);
  db.exec("CREATE TRIGGER reject_event BEFORE INSERT ON account_login_events BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  await assert.rejects(a.start('alice','pending',future,context),/fixture failure/);
  assert.equal(await a.state('alice','pending'),'missing');
});
