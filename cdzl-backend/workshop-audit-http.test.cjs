const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module}=require('@nestjs/common');
const {NestFactory, APP_INTERCEPTOR, APP_GUARD}=require('@nestjs/core');
const {AuditService}=require('./src/audit/audit.service');
const {AuditInterceptor}=require('./src/audit/audit.interceptor');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {WorkshopAdminController}=require('./src/permissions/workshop-self.controller');

test('Nest workshop writes trigger the shared audit interceptor without manual persistence', {timeout:10000},async t=>{
  const rows=[];
  const audit=new AuditService({create:x=>x, save:async x=>{rows.push(x);return x}}, {options:{type:'fixture'}}, new Proxy({},{get:()=>()=>{}}));
  const target='30000000-1234-4000-8000-123456789abc';
  const operator='40000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID='10000000-1234-4000-8000-123456789abc';
  delete process.env.MEME_PERMISSION_SERVICE_ID;
  let grant=null;
  const svc=new PermissionsService({findOne:async()=>grant?{...grant}:null,create:x=>x,
    save:async x=>{grant=x;return x},delete:async()=>{grant=null}});
  class Fixture {}
  Module({controllers:[WorkshopAdminController],providers:[{provide:AuditService,useValue:audit},
    {provide:PermissionsService,useValue:svc},{provide:APP_GUARD,useClass:RolesGuard},
    {provide:APP_INTERCEPTOR,useClass:AuditInterceptor}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.setGlobalPrefix('api/v1');
  app.use((req,res,next)=>{req.user={id:operator,role:'admin',username:'synthetic'};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/api/v1/admin/workshop-access/'+target+'/drama';
  for(const [before,level,action] of [[null,'read','create'],['read','write','update'],['write',null,'revoke']]) {
    const response=await fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({level})});
    await response.arrayBuffer();assert.equal(response.status,200);
    await new Promise(resolve=>setImmediate(resolve));
    const row=rows.at(-1);
    assert.equal(row?.resource,'permission');assert.equal(row.resourceId,target);
    assert.equal(row.userId,operator);assert.equal(row.action,action);
    assert.equal(row.before.level,before);assert.equal(row.after.level,level);
    assert.equal(row.details.outcome,'write_completed');assert.equal(row.status,'success');
  }
  assert.equal(rows.length,3);
});
