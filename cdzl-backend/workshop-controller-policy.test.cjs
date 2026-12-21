const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {DramaController}=require('./src/drama/drama.controller');
const {MemeController}=require('./src/meme/meme.controller');
const {workshopAccessGuard}=require('./src/permissions/workshop-access.guard');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {METHOD_METADATA}=require('@nestjs/common/constants');
const {RequestMethod}=require('@nestjs/common');

test('the actual GET model probe requires write while catalog reads stay read-only',async()=>{
  let level='read';
  const svc=new PermissionsService({findOne:async({where})=>({userId:where.userId,serviceId:where.serviceId,level})});
  const check=(controller,name,app)=>{
    const handler=controller.prototype[name];
    const method=RequestMethod[Reflect.getMetadata(METHOD_METADATA,handler)];
    assert.ok(method);
    const Guard=workshopAccessGuard(app);
    return new Guard(svc).canActivate({getHandler:()=>handler,switchToHttp:()=>({getRequest:()=>({method,user:{id:'alice'}})})});
  };
  assert.equal(await check(DramaController,'renders','drama'),true);
  assert.equal(await check(MemeController,'history','meme'),true);
  await assert.rejects(check(DramaController,'llmProbe','drama'),{status:403});
  await assert.rejects(check(MemeController,'generate','meme'),{status:403});
  level='write';
  assert.equal(await check(DramaController,'llmProbe','drama'),true);
  assert.equal(await check(MemeController,'generate','meme'),true);
});
