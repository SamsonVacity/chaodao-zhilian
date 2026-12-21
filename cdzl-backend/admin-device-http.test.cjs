const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module,RequestMethod}=require('@nestjs/common');
const {PATH_METADATA,METHOD_METADATA}=require('@nestjs/common/constants');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {UsersService}=require('./src/users/users.service');
const {AdminUsersController}=require('./src/users/admin-users.controller');
const {AccountActivity}=require('./src/auth/account-activity');

test('HTTP suspension and reactivation leave previous device families inactive and preserve peer sessions',{timeout:8000},async t=>{
  const target='30000000-1234-4000-8000-123456789abc';
  const actor='40000000-1234-4000-8000-123456789abc';
  const handler=Object.getOwnPropertyNames(AdminUsersController.prototype).map(k=>AdminUsersController.prototype[k]).find(f=>/^:\w+\/status$/.test(Reflect.getMetadata(PATH_METADATA,f)));
  assert.ok(handler);
  const method=RequestMethod[Reflect.getMetadata(METHOD_METADATA,handler)];
  let state={user:{id:target,username:'fixture',role:'user',isActive:true},devices:[{owner:target,id:'first',active:true},{owner:target,id:'second',active:true},{owner:actor,id:'peer',active:true}]};
  let fail=true;
  const manager={transaction:async(_,run)=>{
    const next=structuredClone(state);
    const tx={createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
      findOne:async({where})=>{assert.equal(where.id,target);return {...next.user}},
      save:async row=>Object.assign(next.user,row),
      query:async(sql,args)=>{
        assert.match(sql,/UPDATE account_browser_sessions SET revoked_at = CURRENT_TIMESTAMP\s+WHERE user_id = \$1 AND revoked_at IS NULL$/);
        assert.deepEqual(args,[target]);
        for(const device of next.devices)if(device.owner===args[0])device.active=false;
        if(fail)throw Error('synthetic failure');
      }};
    const result=await run({getRepository:()=>tx});state=next;return result;
  }};
  const audit={log:async()=>({})};
  const service=new UsersService({manager,findOne:async()=>({...state.user})},audit);
  const activity=new AccountActivity({query:async(_,args)=>state.devices.filter(d=>d.owner===args[0]&&d.id===args[1])});
  const providers=Reflect.getMetadata('design:paramtypes',AdminUsersController).map(provide=>({provide,useValue:provide===UsersService?service:audit}));
  class Fixture {}
  Module({controllers:[AdminUsersController],providers:[...providers,{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{abortOnError:false,logger:false});
  t.after(()=>app.close());
  app.use((req,res,next)=>{req.user={id:actor,role:'admin'};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/'+Reflect.getMetadata(PATH_METADATA,AdminUsersController)+'/'+target+'/status';
  const set=async isActive=>{const r=await fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify({isActive})});await r.arrayBuffer();return r.status};
  assert.equal(await set(false),500);
  assert.equal(state.user.isActive,true);
  assert.equal(await activity.state(target,'first'),'active');
  fail=false;
  for(const enabled of [false,true]){
    assert.equal(await set(enabled),200);
    assert.equal(state.user.isActive,enabled);
    assert.equal(await activity.state(target,'first'),'inactive');
    assert.equal(await activity.state(target,'second'),'inactive');
    assert.equal(await activity.state(actor,'peer'),'active');
  }
});
