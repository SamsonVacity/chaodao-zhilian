const { test } = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
require('reflect-metadata');
const {Module, UnauthorizedException} = require('@nestjs/common');
const {NestFactory} = require('@nestjs/core');
const {PassportStrategy} = require('@nestjs/passport');
const {Strategy, ExtractJwt} = require('passport-jwt');
const {JwtService} = require('@nestjs/jwt');
const {AccountActivityReader} = require('./src/auth/account-activity-reader');
const {AccountActivityController} = require('./src/auth/account-activity.controller');
const {TokenBlacklist} = require('./src/auth/token-blacklist');

test('HTTP account activity: JWT required, safe projection, owner binding and pagination', async t => {
  // Isolated test identity provider. The production JwtStrategy is tested separately.
  const secret = randomUUID();
  const jwt = new JwtService({secret});
  class FixtureStrategy extends PassportStrategy(Strategy, 'jwt') {
    constructor() { super({secretOrKey:secret, jwtFromRequest:ExtractJwt.fromAuthHeaderAsBearerToken()}); }
    validate(payload) {
      if(payload.tokenUse !== 'access') throw new UnauthorizedException();
      return {id:payload.sub, sid:payload.sid};
    }
  }
  const current = randomUUID(), other = randomUUID(), selector = randomUUID();
  const invalidations = [];
  const reader = new AccountActivityReader({
    history: async (owner,page,limit) => ({page,limit,hasMore:false,items:[{id:owner+'-event',family_id:other}]}),
    sessions: async (owner,sid) => [{id:owner+'-row',current:sid===current,family_id:current}],
    revokeOther: async (owner,sid,id) => owner==='alice' && sid===current && id===selector ? other : null,
  });
  class FixtureModule {}
  Module({controllers:[AccountActivityController],providers:[FixtureStrategy,
    {provide:AccountActivityReader,useValue:reader},
    {provide:TokenBlacklist,useValue:{revokeFamily:id=>invalidations.push(id)}},
  ]})(FixtureModule);
  const app = await NestFactory.create(FixtureModule,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.setGlobalPrefix('api/v1');
  await app.listen(0,'127.0.0.1');
  const base = (await app.getUrl())+'/api/v1/auth/';
  const call = async (path,owner,method='GET') => {
    const headers = owner ? {Authorization:'Bearer '+jwt.sign({sub:owner,sid:current,tokenUse:'access'},{expiresIn:'1m'})} : {};
    return fetch(base+path,{method,headers,redirect:'error'});
  };
  for(const [path,verb] of [['sessions','GET'],['login-history','GET'],['sessions/'+selector,'DELETE']]) {
    assert.equal((await call(path,null,verb)).status,401);
  }
  const history = await call('login-history?userId=bob&page=2&limit=3','alice');
  assert.equal(history.status,200);
  assert.match(history.headers.get('cache-control'),/no-store/);
  assert.deepEqual(await history.json(),{items:[{id:'alice-event'}],page:2,limit:3,hasMore:false});
  assert.equal((await call('login-history?limit=51','alice')).status,400);
  const sessions=await call('sessions?userId=bob','alice');
  assert.deepEqual(await sessions.json(),{canRevoke:true,items:[{id:'alice-row',current:true}]});
  assert.equal((await call('sessions/'+selector,'bob','DELETE')).status,404);
  assert.deepEqual(invalidations,[]);
  const revoked=await call('sessions/'+selector,'alice','DELETE');
  assert.equal(revoked.status,200);
  assert.deepEqual(await revoked.json(),{revoked:true});
  assert.deepEqual(invalidations,[other]);
});
