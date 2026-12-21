const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module,RequestMethod}=require('@nestjs/common');
const {PATH_METADATA,METHOD_METADATA}=require('@nestjs/common/constants');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {UsersService}=require('./src/users/users.service');
const {AdminUsersController}=require('./src/users/admin-users.controller');

test('admin status route protects last admin and does not restore renewal on reactivation', {timeout:8000},async t=>{
  const target='30000000-1234-4000-8000-123456789abc';
  const operator='40000000-1234-4000-8000-123456789abc';
  const routes=Object.getOwnPropertyNames(AdminUsersController.prototype).map(k=>AdminUsersController.prototype[k]);
  const handler=routes.find(f=>/^:\w+\/status$/.test(Reflect.getMetadata(PATH_METADATA,f)));
  assert.ok(handler,'expected status route');
  const row={id:target,role:'admin',isActive:true,username:'fixture',refreshToken:'synthetic'};
  let admins=1,writes=0;
  const repo={findOne:async({where})=>{assert.equal(where.id,target);return {...row}},
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    count:async()=>admins,save:async value=>{writes++;return Object.assign(row,value)}};
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  const audit={log:async()=>({})};
  const service=new UsersService(repo,audit);
  const providers=Reflect.getMetadata('design:paramtypes',AdminUsersController).map(provide=>({provide,useValue:provide===UsersService?service:audit}));
  class Fixture {}
  Module({controllers:[AdminUsersController],providers:[...providers,{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{abortOnError:false,logger:false});
  t.after(()=>app.close());
  let role='user';
  app.use((req,res,next)=>{req.user={id:operator,role};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/'+Reflect.getMetadata(PATH_METADATA,AdminUsersController)+'/'+target+'/status';
  const method=RequestMethod[Reflect.getMetadata(METHOD_METADATA,handler)];
  const set=async isActive=>{const response=await fetch(url,{method,headers:{'content-type':'application/json'},body:JSON.stringify({isActive})});await response.arrayBuffer();return response.status};
  assert.equal(await set(false),403);
  role='admin';
  assert.equal(await set(false),409);
  assert.equal(writes,0);
  admins=2;
  assert.equal(await set(false),200);
  assert.equal(row.isActive,false);assert.equal(row.refreshToken,null);
  assert.equal(await set(true),200);
  assert.equal(row.isActive,true);assert.equal(row.refreshToken,null);
  assert.equal(writes,2);
});
