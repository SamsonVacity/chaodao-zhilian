// Optional isolated PostgreSQL runtime, no shared database connections.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AccountActivity}=require('./src/auth/account-activity');
const prefix=process.env.CDZL_PG_FIXTURE;
test('SQL device management: revoke one other device and retain owner and peer sessions',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE account_browser_sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,
    family_id uuid UNIQUE,expires_at timestamptz NOT NULL,revoked_at timestamptz,
    last_seen_at timestamptz DEFAULT now(),created_at timestamptz DEFAULT now(),browser text,os text,ip inet)`);
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows});
  const activity=new AccountActivity({...port(db),transaction:fn=>db.transaction(tx=>fn(port(tx)))});
  const [actor,peer,current,second,other,expired]=Array.from({length:6},()=>randomUUID());
  const later=new Date(Date.now()+3600000);
  await activity.start(actor,current,later);
  await activity.start(actor,second,later);
  await activity.start(peer,other,later);
  await activity.start(actor,expired,new Date(Date.now()-60000));
  assert.equal(await activity.state(actor,expired),'inactive');
  assert.equal(await activity.renew(actor,expired,later),false);
  const own=await activity.sessions(actor,current);
  const [external]=await activity.sessions(peer,other);
  assert.equal(own.length,2);
  const target=own.find(row=>!row.current);
  assert.equal(await activity.revokeOther(actor,current,external.id),null);
  assert.equal(await activity.revokeOther(actor,current,own.find(row=>row.current).id),null);
  assert.equal(await activity.revokeOther(actor,expired,target.id),null);
  assert.equal(await activity.revokeOther(actor,current,target.id),second);
  assert.equal(await activity.revokeOther(actor,current,target.id),null);
  assert.equal(await activity.renew(actor,second,later),false);
  assert.equal(await activity.state(peer,other),'active');
  assert.equal(await activity.state(actor,current),'active');
  assert.equal((await activity.sessions(actor,current)).length,1);
});
