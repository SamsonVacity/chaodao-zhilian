const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module}=require('@nestjs/common');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {PermissionsModule}=require('./src/permissions/permissions.module');
const {WorkshopAdminController}=require('./src/permissions/workshop-self.controller');

test('only platform admins can inspect another account workshop summary',async t=>{
  assert.ok(Reflect.getMetadata('controllers',PermissionsModule).includes(WorkshopAdminController));
  const target='30000000-1234-4000-8000-123456789abc';
  const drama='10000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama;
  process.env.MEME_PERMISSION_SERVICE_ID='20000000-1234-4000-8000-123456789abc';
  const calls=[];
  const svc=new PermissionsService({findOne:async({where})=>{
    calls.push(where.userId);
    return where.serviceId===drama?{...where,level:'read'}:null;
  }});
  class Fixture {}
  Module({controllers:[WorkshopAdminController],providers:[{provide:PermissionsService,useValue:svc},{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  let role='user';
  app.use((req,res,next)=>{req.user={id:'fixture-operator',role};next()});
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/admin/workshop-access/';
  assert.equal((await fetch(base+target)).status,403);
  role='maintainer';assert.equal((await fetch(base+target)).status,403);
  role='admin';assert.equal((await fetch(base+'invalid')).status,400);
  assert.deepEqual(calls,[]);
  const response=await fetch(base+target);
  assert.equal(response.status,200);
  assert.equal(response.headers.get('cache-control'),'private, no-store');
  assert.deepEqual(await response.json(),[
    {app:'drama',configured:true,level:'read',canRead:true,canWrite:false},
    {app:'meme',configured:true,level:null,canRead:false,canWrite:false},
  ]);
  assert.deepEqual(calls,[target,target]);
});
