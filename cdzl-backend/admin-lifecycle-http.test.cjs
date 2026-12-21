const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module,RequestMethod}=require('@nestjs/common');
const {PATH_METADATA,METHOD_METADATA}=require('@nestjs/common/constants');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {UsersService}=require('./src/users/users.service');
const {AdminUsersController}=require('./src/users/admin-users.controller');

test('real account deletion endpoint rejects the last active admin before soft removal', {timeout:8000},async t=>{
  const target='30000000-1234-4000-8000-123456789abc';
  const actor='40000000-1234-4000-8000-123456789abc';
  const routes=Object.getOwnPropertyNames(AdminUsersController.prototype).map(k=>AdminUsersController.prototype[k]);
  const handler=routes.find(f=>Reflect.getMetadata(METHOD_METADATA,f)===RequestMethod.DELETE && /^:\w+$/.test(Reflect.getMetadata(PATH_METADATA,f)));
  assert.ok(handler,'expected the admin single-account deletion route');
  const removed=[];
  let admins=1;
  const repo={findOne:async({where})=>{assert.equal(where.id,target);return {id:target,role:'admin',isActive:true,username:'fixture'}},
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    save:async row=>{assert.equal(row.isActive,false);assert.equal(row.refreshToken,null);return row},
    count:async()=>admins,softRemove:async row=>removed.push(row.id)};
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  const audit={log:async()=>({})};
  const service=new UsersService(repo,audit);
  const providers=Reflect.getMetadata('design:paramtypes',AdminUsersController).map(provide=>({provide,useValue:provide===UsersService?service:audit}));
  class Fixture {}
  Module({controllers:[AdminUsersController],providers:[...providers,{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{abortOnError:false,logger:false});
  t.after(()=>app.close());
  let role='user';
  app.use((req,res,next)=>{req.user={id:actor,role};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/'+Reflect.getMetadata(PATH_METADATA,AdminUsersController)+'/'+target;
  const remove=async()=>{const response=await fetch(url,{method:'DELETE'});await response.arrayBuffer();return response.status};
  assert.equal(await remove(),403);
  role='admin';
  assert.equal(await remove(),409);
  assert.deepEqual(removed,[]);
  admins=2;
  assert.ok([200,204].includes(await remove()));
  assert.deepEqual(removed,[target]);
});
