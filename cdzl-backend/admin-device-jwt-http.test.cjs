const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
require('reflect-metadata');
const {Module,Controller,Get,Req,UseGuards}=require('@nestjs/common');
const {NestFactory}=require('@nestjs/core');
const {AuthGuard}=require('@nestjs/passport');
const {JwtService}=require('@nestjs/jwt');
const {JwtStrategy}=require('./src/auth/strategies/jwt.strategy');
const {UsersService}=require('./src/users/users.service');
const {AccountActivity}=require('./src/auth/account-activity');

test('signed loopback HTTP access checks device revocation after suspension, restoration and role change',{timeout:10000},async t=>{
  const secret=randomBytes(48).toString('hex');
  const jwt=new JwtService({secret});
  const users=new Map(['alice','bob'].map(id=>[id,{id,username:id,role:'user',isActive:true}]));
  const devices=new Map();
  const repo={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async({where})=>({...users.get(where.id)}),
    save:async row=>{users.set(row.id,row);return row},
    softRemove:async row=>{users.delete(row.id)},
    query:async(sql,[id,family])=>{
      if(sql.startsWith('UPDATE account_browser_sessions')){
        for(const device of devices.values())if(device.id===id)device.active=false;
        return [];
      }
      assert.match(sql,/^SELECT revoked_at IS NULL/);
      const device=devices.get(family);
      return device?.id===id?[{active:device.active}]:[];
    },
  };
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>repo})};
  const accounts=new UsersService(repo,{});
  const activity=new AccountActivity(repo);
  const dependencies={ConfigService:{get:key=>key==='JWT_SECRET'?secret:undefined},UsersService:accounts,AccountActivity:activity,TokenBlacklist:{isFamilyRevoked:()=>false}};
  const args=Reflect.getMetadata('design:paramtypes',JwtStrategy).map(type=>{
    assert.ok(dependencies[type.name],type.name);return dependencies[type.name];
  });
  const strategy=new JwtStrategy(...args);
  class Probe { current(req){return {id:req.user.id,role:req.user.role}} }
  Controller('fixture')(Probe);
  UseGuards(AuthGuard('jwt'))(Probe);
  Get()(Probe.prototype,'current',Object.getOwnPropertyDescriptor(Probe.prototype,'current'));
  Req()(Probe.prototype,'current',0);
  class Fixture {}
  Module({controllers:[Probe],providers:[{provide:JwtStrategy,useValue:strategy}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/fixture';
  const issue=id=>{
    const sid=randomUUID();devices.set(sid,{id,active:true});
    return jwt.sign({sub:id,sid,tokenUse:'access'},{expiresIn:120});
  };
  const check=async(token,status)=>{
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error'});
    const body=await response.json();assert.equal(response.status,status);return body;
  };
  const first=issue('alice'),second=issue('alice'),peer=issue('bob');
  const legacy=jwt.sign({sub:'alice',tokenUse:'access'},{expiresIn:120});
  await check(legacy,401);
  await check(jwt.sign({sub:'alice',sid:' ',tokenUse:'access'},{expiresIn:120}),401);
  assert.equal((await check(first,200)).id,'alice');
  await check(second,200);
  await accounts.updateStatus('alice',false);
  await check(first,401);await check(peer,200);
  await accounts.updateStatus('alice',true);
  await check(legacy,401);
  await check(first,401);await check(second,401);
  const fresh=issue('alice');await check(fresh,200);
  await accounts.updateRole('alice','maintainer');
  await check(fresh,401);await check(peer,200);
  const promoted=issue('alice');
  assert.equal((await check(promoted,200)).role,'maintainer');
  const laptop=issue('alice');
  await accounts.updateRoleByRoleId('alice',randomUUID());
  await check(promoted,401);await check(laptop,401);
  const beforeReset=issue('alice');
  await check(beforeReset,200);
  await accounts.update('alice',{password:'a'.repeat(32)+':'+'b'.repeat(128)});
  await check(beforeReset,401);await check(peer,200);
  const beforeDelete=issue('alice');
  await accounts.update('alice',{nickname:'profile edit'});
  await check(beforeDelete,200);
  const restored={...users.get('alice')};
  await accounts.remove('alice');
  assert.equal(users.has('alice'),false);
  await check(beforeDelete,401);
  // Even a restored active profile cannot reactivate the old device families.
  users.set('alice',restored);
  for(const old of [first,second,fresh,promoted,laptop,beforeReset,beforeDelete])await check(old,401);
  await check(issue('alice'),200);await check(peer,200);
});
