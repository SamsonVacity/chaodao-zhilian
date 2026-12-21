// Isolated test: real password verification and AuthService, no external database or credentials.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {JwtService}=require('@nestjs/jwt');
const {AuthService}=require('./src/auth/auth.service');
const {hashPassword}=require('./src/auth/password-utils');
const {AccountActivity}=require('./src/auth/account-activity');
const prefix=process.env.CDZL_PG_FIXTURE;
test('password login, rotation, proxy validation and logout share one registered device',{skip:!prefix,timeout:20000},async t=>{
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
  const password=randomBytes(24).toString('hex')+'!Ab1';
  const account={id:randomUUID(),username:'fixture',role:'user',isActive:true,mfaEnabled:false};
  const digest=hashPassword(password);
  const users={findById:async id=>id===account.id?{...account}:null,
    findByUsernameWithPassword:async name=>name===account.username?{...account,password:digest}:null,
    updateLastLogin:async id=>assert.equal(id,account.id)};
  const revoked=new Set(),used=new Set();
  const blacklist={isFamilyRevoked:id=>revoked.has(id),isBlacklisted:token=>used.has(token),
    add:token=>used.add(token),revokeFamily:id=>revoked.add(id)};
  const limiter={isLocked:async()=>false,recordSuccess:async()=>{},recordFailure:async()=>{}};
  const auth=new AuthService(users,jwt,{log:async()=>{}},limiter,blacklist,{},{},activity);
  const pair=await auth.login({username:account.username,password},'127.0.0.1','fixture');
  assert.ok(pair.accessToken && pair.refreshToken);
  assert.equal(pair.user.password,undefined);
  const sid=jwt.verify(pair.accessToken).sid;
  assert.equal(await activity.state(account.id,sid),'active');
  const rotated=await auth.refreshToken(pair.refreshToken);
  const verified=await auth.verifyWithRefresh(rotated.accessToken);
  assert.equal(verified.user.sid,sid);
  assert.equal(jwt.verify(verified.newToken).sid,sid);
  assert.equal((await activity.history(account.id,1,10)).items.length,1);
  await auth.logout(account.id,'127.0.0.1','fixture',rotated.accessToken);
  assert.equal(await activity.state(account.id,sid),'inactive');
  await assert.rejects(auth.verifyWithRefresh(verified.newToken),{status:401});
  await assert.rejects(auth.refreshToken(rotated.refreshToken),{status:401});
  assert.equal((await activity.sessions(account.id,sid)).length,0);

  // The second-factor provider is a fixture. Use the actual service for both login stages.
  account.mfaEnabled=true;
  let consumed=0;
  const mfa={consume:async(id,code)=>{
    assert.equal(id,account.id);
    assert.equal(code,'fixture-code');
    consumed++;
  }};
  const twoStep=new AuthService(users,jwt,{log:async()=>{}},limiter,blacklist,{},mfa,activity);
  const challenge=await twoStep.login({username:account.username,password},'127.0.0.1','fixture');
  assert.ok(challenge.mfaToken && !challenge.accessToken && !challenge.refreshToken);
  assert.equal((await activity.sessions(account.id,null)).length,0);
  const completed=await twoStep.completeMfaLogin(challenge.mfaToken,'fixture-code','127.0.0.1','fixture');
  assert.equal(consumed,1);
  const family=jwt.verify(completed.accessToken).sid;
  assert.ok(family && family!==sid);
  assert.equal(await activity.state(account.id,family),'active');
  const next=await twoStep.refreshToken(completed.refreshToken);
  assert.equal(jwt.verify(next.accessToken).sid,family);
  assert.equal((await activity.history(account.id,1,10)).items.filter(e=>e.method==='mfa' && e.result==='success').length,1);
  await twoStep.logout(account.id,'127.0.0.1','fixture',next.accessToken);
  assert.equal(await activity.state(account.id,family),'inactive');
});
