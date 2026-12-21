// Opt-in, standalone test process. No server configuration, external credentials or shared database.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {JwtService}=require('@nestjs/jwt');
const {AuthService}=require('./src/auth/auth.service');
const {AccountActivity}=require('./src/auth/account-activity');
const {JwtStrategy}=require('./src/auth/strategies/jwt.strategy');
const prefix=process.env.CDZL_PG_FIXTURE;
test('AuthService login completion issues a registered device and rotation preserves one login event',{skip:!prefix,timeout:15000},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE account_browser_sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,
    family_id uuid UNIQUE,expires_at timestamptz NOT NULL,revoked_at timestamptz,
    created_at timestamptz DEFAULT now(),last_seen_at timestamptz DEFAULT now(),browser text,os text,ip inet);
    CREATE TABLE account_login_events(id uuid PRIMARY KEY,user_id uuid NOT NULL,result text,method text,
    browser text,os text,ip inet,occurred_at timestamptz DEFAULT now())`);
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows});
  const activity=new AccountActivity({...port(db),transaction:fn=>db.transaction(tx=>fn(port(tx)))});
  const secret=randomBytes(48).toString('hex');
  process.env.JWT_SECRET=secret;
  t.after(()=>{delete process.env.JWT_SECRET});
  const jwt=new JwtService({secret,signOptions:{expiresIn:600}});
  const account={id:randomUUID(),username:'synthetic',role:'user',isActive:true};
  const users={findById:async id=>id===account.id?{...account}:null,updateLastLogin:async id=>assert.equal(id,account.id)};
  const retired=new Set(),used=new Set();
  const blacklist={isFamilyRevoked:id=>retired.has(id),isBlacklisted:token=>used.has(token),
    add:token=>used.add(token),revokeFamily:id=>retired.add(id)};
  const auth=new AuthService(users,jwt,{log:async()=>({})},{},blacklist,{},{},activity);
  const strategy=new JwtStrategy({get:()=>secret},users,blacklist,activity);
  const pair=await auth.finishLogin({...account},undefined,'127.0.0.1','fixture');
  const access=jwt.verify(pair.accessToken);
  assert.equal(access.tokenUse,'access');assert.ok(access.sid);
  assert.equal(jwt.verify(pair.refreshToken).sid,access.sid);
  assert.equal((await strategy.validate(access)).id,account.id);
  const rotated=await auth.refreshToken(pair.refreshToken);
  assert.ok(rotated.refreshToken!==pair.refreshToken);
  const updated=jwt.verify(rotated.accessToken);
  assert.equal(updated.sid,access.sid);
  assert.equal((await strategy.validate(updated)).id,account.id);
  assert.equal((await activity.sessions(account.id,access.sid)).length,1);
  const events=await activity.history(account.id,1,10);
  assert.equal(events.items.length,1);assert.equal(events.items[0].method,'password');
  await activity.end(account.id,access.sid);
  await assert.rejects(auth.refreshToken(rotated.refreshToken),{status:401});
  await assert.rejects(strategy.validate(updated),{status:401});
  assert.equal((await activity.sessions(account.id,access.sid)).length,0);
});
