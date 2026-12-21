const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {PermissionLevel}=require('./src/permissions/entities/service-permission.entity');
const level=Object.values(PermissionLevel)[0];
test('grant and revoke affect only the selected account and service on the next check',async()=>{
  const rows=new Map();
  const key=r=>JSON.stringify([r.userId,r.serviceId]);
  const svc=new PermissionsService({create:r=>r,save:async r=>{rows.set(key(r),r);return r},
    findOne:async({where})=>rows.get(key(where)),delete:async where=>rows.delete(key(where))});
  assert.equal((await svc.check('alice','drama')).hasAccess,false);
  await svc.upsert('alice','drama',level);
  await svc.upsert('bob','drama',level);
  assert.deepEqual(await svc.check('alice','drama'),{hasAccess:true,level});
  assert.equal((await svc.check('alice','meme')).hasAccess,false);
  await svc.revoke('alice','drama');
  assert.equal((await svc.check('alice','drama')).hasAccess,false);
  assert.equal((await svc.check('bob','drama')).hasAccess,true);
});
test('incomplete selectors deny before repository calls including bulk writes',async()=>{
  const svc=new PermissionsService({findOne:assert.fail,find:assert.fail,delete:assert.fail,save:assert.fail});
  for(const id of [null,undefined,'',' ',[],0]){
    assert.deepEqual(await svc.check(id,'drama'),{hasAccess:false,level:null});
    assert.equal(await svc.getUserPermissionForService('alice',id),null);
    await assert.rejects(svc.revoke('alice',id),{status:400});
    await assert.rejects(svc.findByUser(id),{status:400});
    await assert.rejects(svc.batchUpsert('alice',[{serviceId:'drama',level},{serviceId:id,level}]),{status:400});
    await assert.rejects(svc.batchUpsertItems([{userId:'alice',serviceId:'meme',level},{userId:id,serviceId:'drama',level}]),{status:400});
  }
});
