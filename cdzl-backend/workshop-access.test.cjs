const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workshopAccessGuard}=require('./src/permissions/workshop-access.guard');
const {PermissionsService}=require('./src/permissions/permissions.service');
const context=(id,method)=>({switchToHttp:()=>({getRequest:()=>({
  user:{id,role:'admin'},method,query:{serviceId:'other'},body:{userId:'bob'},
})})});
test('protected workshop checks actual actor, fixed service, active account and current grant',async()=>{
  const grants=new Map([['alice','read'],['bob','admin']]);
  let enabled=true;
  const svc=new PermissionsService({findOne:async({where})=>{
    assert.equal(where.serviceId,'studio');
    assert.equal(where.user.isActive,true);
    const level=grants.get(where.userId);
    return enabled && level ? {userId:where.userId,serviceId:'studio',level}:null;
  }});
  const Guard=workshopAccessGuard('studio');
  const guard=new Guard(svc);
  await assert.rejects(guard.canActivate(context(undefined,'GET')),{status:401});
  for(const verb of ['GET','HEAD'])assert.equal(await guard.canActivate(context('alice',verb)),true);
  for(const verb of ['POST','PUT','PATCH','DELETE'])await assert.rejects(guard.canActivate(context('alice',verb)),{status:403});
  grants.set('alice','write');
  assert.equal(await guard.canActivate(context('alice','POST')),true);
  grants.delete('alice');
  await assert.rejects(guard.canActivate(context('alice','GET')),{status:403});
  assert.equal(await guard.canActivate(context('bob','POST')),true);
  enabled=false;
  await assert.rejects(guard.canActivate(context('bob','GET')),{status:403});
});
