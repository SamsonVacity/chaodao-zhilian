// CDZL_PG_FIXTURE: temporary npm prefix with @electric-sql/pglite@0.3.14.
// Exercise the application device-enrolment and renewal SQL without external services.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AccountActivity}=require('./src/auth/account-activity');
const prefix=process.env.CDZL_PG_FIXTURE;
test('login event and session start are atomic; renewal never shortens device lifetime',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE account_browser_sessions (
    id uuid PRIMARY KEY,user_id uuid NOT NULL,family_id uuid UNIQUE,expires_at timestamptz NOT NULL,
    revoked_at timestamptz,created_at timestamptz DEFAULT now(),last_seen_at timestamptz DEFAULT now(),
    browser text,os text,ip inet);
    CREATE TABLE account_login_events (id uuid PRIMARY KEY,user_id uuid NOT NULL,result text,method text,
    browser text,os text,ip inet,occurred_at timestamptz DEFAULT now(),CONSTRAINT fixture_failure CHECK(result <> 'success'));`);
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows});
  const activity=new AccountActivity({...port(db),transaction:run=>db.transaction(tx=>run(port(tx)))});
  const owner=randomUUID(), family=randomUUID();
  const context={method:'password',ip:'127.0.0.1',userAgent:'fixture'};
  const expires=new Date(Date.now()+3600000);
  await assert.rejects(activity.start(owner,family,expires,context),/fixture_failure/);
  assert.equal(await activity.state(owner,family),'missing');
  assert.equal(await activity.renew(owner,family,expires),false);
  await db.exec('ALTER TABLE account_login_events DROP CONSTRAINT fixture_failure');
  await activity.start(owner,family,expires,context);
  const later=new Date(expires.getTime()+3600000);
  assert.equal(await activity.renew(owner,family,later),true);
  assert.equal(await activity.renew(owner,family,expires),true);
  const sessions=await activity.sessions(owner,family);
  assert.equal(sessions.length,1);
  assert.equal(new Date(sessions[0].expiresAt).getTime(),later.getTime());
  const history=await activity.history(owner,1,10);
  assert.equal(history.items.length,1);
  assert.equal(history.items[0].method,'password');
  assert.equal(history.items[0].result,'success');
  await activity.end(owner,family);
  assert.equal(await activity.renew(owner,family,later),false);
  assert.equal(await activity.state(owner,family),'inactive');
});
