const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {JwtService}=require('@nestjs/jwt');
const {AuthService}=require('./src/auth/auth.service');
test('only registered devices rotate; proxy verification uses live account status and role',async t=>{
  const secret=randomBytes(48).toString('hex');
  process.env.JWT_SECRET=secret;
  t.after(()=>{delete process.env.JWT_SECRET});
  const jwt=new JwtService({secret,signOptions:{expiresIn:300}});
  const account={id:randomUUID(),username:'fixture',role:'user',isActive:true};
  const sessions=new Set();let starts=0;
  const activity={start:async(_,sid)=>{starts++;sessions.add(sid)},state:async(_,sid)=>sessions.has(sid)?'active':'missing',renew:async(_,sid)=>sessions.has(sid)};
  const users={findById:async()=>({...account}),updateLastLogin:async()=>{}};
  const auth=new AuthService(users,jwt,{log:async()=>{}},{},{isFamilyRevoked:()=>false,isBlacklisted:()=>false,add(){}},{},{},activity);
  const login=await auth.finishLogin({...account});
  const pair=await auth.refreshToken(login.refreshToken);
  account.role='maintainer';
  const checked=await auth.verifyWithRefresh(pair.accessToken);
  assert.equal(checked.user.role,'maintainer');
  assert.equal(jwt.verify(checked.newToken).role,'maintainer');
  account.isActive=false;
  await assert.rejects(auth.verifyWithRefresh(pair.accessToken),{status:401});
  account.isActive=true;sessions.clear();
  await assert.rejects(auth.refreshToken(pair.refreshToken),{status:401});
  await assert.rejects(auth.verifyToken(pair.accessToken),{status:401});
  for(const tokenUse of ['access','refresh']){
    const legacy=jwt.sign({sub:account.id,tokenUse});
    await assert.rejects(tokenUse==='access'?auth.verifyWithRefresh(legacy):auth.refreshToken(legacy),{status:401});
  }
  assert.equal(starts,1);
});
