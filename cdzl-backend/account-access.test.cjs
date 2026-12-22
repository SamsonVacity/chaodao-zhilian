const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {JwtService} = require('@nestjs/jwt');
const {UnauthorizedException} = require('@nestjs/common');
const {JwtStrategy} = require('./src/auth/strategies/jwt.strategy');
const {AuthService} = require('./src/auth/auth.service');
const {AccountActivityReader} = require('./src/auth/account-activity-reader');

test('real strategy preserves private session identity and both access paths reject persisted revocation', async () => {
  const secret = randomUUID();
  const jwt = new JwtService({secret,signOptions:{expiresIn:'5m'}});
  const claims = {sub:'owner',sid:randomUUID(),tokenUse:'access'};
  const users = {findById:async id=>({id,isActive:true,role:'user'})};
  const blacklist = {isFamilyRevoked:()=>false};
  let state = 'active';
  const activity = {
    state:async (owner,sid)=>{assert.equal(owner,claims.sub);assert.equal(sid,claims.sid);return state},
    sessions:async (owner,sid)=>[{id:'public',current:owner===claims.sub && sid===claims.sid}],
  };
  const strategy = new JwtStrategy({get:()=>secret},users,blacklist,activity);
  const service = new AuthService(users,jwt,{}, {},blacklist,{}, {},activity);
  const token = jwt.sign(claims);
  const principal = await strategy.validate(jwt.verify(token));
  assert.equal(principal.sid,claims.sid);
  assert(!JSON.stringify(principal).includes(claims.sid));
  const list = await new AccountActivityReader(activity).sessions(principal);
  assert.equal(list.canRevoke,true);
  assert.equal(list.items[0].current,true);
  const rotated = await service.verifyWithRefresh(token);
  assert.equal(jwt.verify(rotated.newToken).sid,claims.sid);
  state = 'inactive';
  await assert.rejects(strategy.validate(jwt.verify(token)),UnauthorizedException);
  await assert.rejects(service.verifyToken(token),UnauthorizedException);
  await assert.rejects(service.verifyWithRefresh(rotated.newToken),UnauthorizedException);
  for (const extra of [{purpose:'mfa'},{tokenUse:'refresh'}]) {
    const invalid = {...claims,...extra};
    await assert.rejects(strategy.validate(invalid),UnauthorizedException);
    await assert.rejects(service.verifyWithRefresh(jwt.sign(invalid)),UnauthorizedException);
  }
  state = 'missing';
  await assert.rejects(strategy.validate(claims),UnauthorizedException);
  await assert.rejects(strategy.validate({sub:'owner'}),UnauthorizedException);
});
