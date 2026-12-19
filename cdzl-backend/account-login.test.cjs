const {test} = require('node:test');
const assert = require('node:assert/strict');
const {AuthService} = require('./src/auth/auth.service');
const {JwtService} = require('@nestjs/jwt');
const {randomUUID} = require('node:crypto');
const {UnauthorizedException} = require('@nestjs/common');
const {hashPassword} = require('./src/auth/password-utils');

test('only completed password and MFA sign-ins register a session; failures record method, not credentials', async () => {
  const started = [], failed = [];
  const password = randomUUID();
  const user = {id:'fixture', username:'example', isActive:true, mfaEnabled:false, password:hashPassword(password)};
  process.env.JWT_SECRET = randomUUID();
  process.env.MFA_ENFORCE = 'true';
  const jwt = new JwtService({secret:process.env.JWT_SECRET, signOptions:{expiresIn:'1h'}});
  const service = new AuthService(
    {updateLastLogin:async()=>{},findByUsernameWithPassword:async()=>user}, jwt, {log:async()=>{}},
    {isLocked:async()=>false,recordSuccess:async()=>{},recordFailure:async()=>{}}, {}, {},
    {consume:async(_id,code)=>{if(code!=='accepted') throw new UnauthorizedException();}},
    {start:async(...args)=>started.push(args),failure:async(...args)=>failed.push(args)},
  );
  const login = input => service.login({username:user.username,password:input},'192.0.2.1','fixture');
  await assert.rejects(login('rejected'),UnauthorizedException);
  assert.equal(started.length,0);
  const tokens = await login(password);
  assert.equal(started.length,1);
  assert.equal(started[0][1],jwt.verify(tokens.accessToken).sid);
  assert.equal(started[0][2].getTime(),jwt.verify(tokens.refreshToken).exp*1000);
  assert.equal(started[0][3].method,'password');
  user.mfaEnabled=true;
  const challenge = await login(password);
  assert.equal(challenge.mfaRequired,true);
  assert.equal(started.length,1);
  await assert.rejects(service.completeMfaLogin(challenge.mfaToken,'rejected'),UnauthorizedException);
  assert.equal(started.length,1);
  assert.deepEqual(failed.map(([,ctx])=>ctx.method),['password','mfa']);
  await service.completeMfaLogin(challenge.mfaToken,'accepted');
  assert.equal(started.length,2);
  assert.equal(started[1][3].method,'mfa');
  assert.equal(JSON.stringify([started,failed]).includes(password),false);
  assert.equal(JSON.stringify([started,failed]).includes('rejected'),false);
});
