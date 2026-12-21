// Optional: CDZL_PG_FIXTURE points to a temporary prefix with @electric-sql/pglite@0.3.14.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AccountActivity}=require('./src/auth/account-activity');
const prefix=process.env.CDZL_PG_FIXTURE;
test('isolated PostgreSQL device revocation, rollback and renewal',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE account_browser_sessions (
    id uuid PRIMARY KEY, user_id uuid NOT NULL, family_id uuid NOT NULL UNIQUE,
    expires_at timestamptz NOT NULL, revoked_at timestamptz,
    created_at timestamptz DEFAULT now(), last_seen_at timestamptz DEFAULT now(),
    browser text, os text, ip inet)`);
  const port=conn=>({query:async(sql,args)=>(await conn.query(sql,args)).rows});
  const storage={...port(db),transaction:run=>db.transaction(tx=>run(port(tx)))};
  const activity=new AccountActivity(storage);
  const [alice,bob,first,second,peer,fresh]=Array.from({length:6},()=>randomUUID());
  const expires=new Date(Date.now()+3600000);
  for(const [owner,sid] of [[alice,first],[alice,second],[bob,peer]])await activity.start(owner,sid,expires);
  assert.equal((await activity.sessions(alice,first)).length,2);
  await assert.rejects(storage.transaction(async tx=>{
    await AccountActivity.revokeAll(tx,alice);
    throw Error('fixture rollback');
  }),/fixture rollback/);
  assert.equal(await activity.state(alice,first),'active');
  await storage.transaction(tx=>AccountActivity.revokeAll(tx,alice));
  await storage.transaction(tx=>AccountActivity.revokeAll(tx,alice));
  for(const sid of [first,second]){
    assert.equal(await activity.state(alice,sid),'inactive');
    assert.equal(await activity.renew(alice,sid,expires),false);
  }
  assert.equal(await activity.renew(bob,peer,expires),true);
  await activity.start(alice,fresh,expires);
  const devices=await activity.sessions(alice,fresh);
  assert.equal(devices.length,1);
  assert.equal(devices[0].current,true);
  assert.equal(await activity.state(alice,first),'inactive');
});
