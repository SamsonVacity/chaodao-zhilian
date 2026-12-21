const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {WorkshopMinimum,workshopAccessGuard}=require('./src/permissions/workshop-access.guard');
const {PermissionLevel}=require('./src/permissions/entities/service-permission.entity');

test('route metadata enforces admin-only actions and permits explicitly read-only POSTs',async()=>{
  let level=PermissionLevel.WRITE;
  const svc=new PermissionsService({findOne:async()=>({userId:'alice',serviceId:'app',level})});
  const Guard=workshopAccessGuard('app');
  const guard=new Guard(svc);
  const routes={manage(){},lookup(){},create(){},broken(){}};
  for(const [name,minimum] of [['manage','admin'],['lookup','read'],['broken','unknown']]){
    WorkshopMinimum(minimum)(routes,name,Object.getOwnPropertyDescriptor(routes,name));
  }
  const check=(name,method)=>guard.canActivate({getHandler:()=>routes[name],switchToHttp:()=>({
    getRequest:()=>({method,user:{id:'alice'},query:{minimum:'read'}}),
  })});
  await assert.rejects(check('manage','GET'),{status:403});
  level=PermissionLevel.ADMIN;
  assert.equal(await check('manage','GET'),true);
  await assert.rejects(check('broken','GET'),{status:403});
  level=PermissionLevel.READ;
  assert.equal(await check('lookup','POST'),true);
  await assert.rejects(check('create','POST'),{status:403});
});
