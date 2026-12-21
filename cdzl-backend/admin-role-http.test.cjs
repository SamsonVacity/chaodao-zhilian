const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module,RequestMethod}=require('@nestjs/common');
const {PATH_METADATA,METHOD_METADATA}=require('@nestjs/common/constants');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {UsersService}=require('./src/users/users.service');
const {AdminUsersController}=require('./src/users/admin-users.controller');

test('admin role endpoint rejects last-admin demotion and clears renewal after a permitted change',{timeout:8000},async t=>{
  const target='30000000-1234-4000-8000-123456789abc';
  const actor='40000000-1234-4000-8000-123456789abc';
  const controllers=Object.getOwnPropertyNames(AdminUsersController.prototype).map(k=>AdminUsersController.prototype[k]);
  const route=controllers.find(f=>/^:\w+\/role$/.test(Reflect.getMetadata(PATH_METADATA,f)));
  assert.ok(route,'expected single account role route');
  const state={id:target,role:'admin',isActive:true,username:'fixture',refreshToken:'synthetic'};
  let admins=1,writes=0;
  const repo={findOne:async({where})=>{assert.equal(where.id,target);return {...state}},
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    count:async()=>admins,save:async row=>{writes++;return Object.assign(state,row)}};
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  const audit={log:async()=>({})};
  const svc=new UsersService(repo,audit);
  const providers=Reflect.getMetadata('design:paramtypes',AdminUsersController).map(provide=>({provide,useValue:provide===UsersService?svc:audit}));
  class Fixture {}
  Module({controllers:[AdminUsersController],providers:[...providers,{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{abortOnError:false,logger:false});
  t.after(()=>app.close());
  let role='user';
  app.use((req,res,next)=>{req.user={id:actor,role};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/'+Reflect.getMetadata(PATH_METADATA,AdminUsersController)+'/'+target+'/role';
  const method=RequestMethod[Reflect.getMetadata(METHOD_METADATA,route)];
  const demote=async()=>{const res=await fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify({role:'user'})});await res.arrayBuffer();return res.status};
  assert.equal(await demote(),403);
  role='admin';
  assert.equal(await demote(),409);
  assert.equal(writes,0);assert.equal(state.role,'admin');
  admins=2;
  assert.equal(await demote(),200);
  assert.equal(writes,1);assert.equal(state.role,'user');assert.equal(state.refreshToken,null);
});
