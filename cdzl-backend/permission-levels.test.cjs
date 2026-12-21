const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {PermissionLevel}=require('./src/permissions/entities/service-permission.entity');
const scope={userId:'alice',serviceId:'studio'};
const levels=Object.values(PermissionLevel);

test('only recognized service levels grant access; invalid persisted levels stay untouched',async()=>{
  let row;
  const svc=new PermissionsService({findOne:async()=>row,save:assert.fail});
  for(const level of levels){
    row={...scope,level};
    assert.deepEqual(await svc.check('alice','studio'),{hasAccess:true,level});
  }
  for(const level of ['legacy-unknown','',null,undefined,{},false]){
    row={...scope,level};
    assert.deepEqual(await svc.check('alice','studio'),{hasAccess:false,level:null});
  }
});

test('reject an invalid final grant before starting either batch or writing a single grant',async()=>{
  const svc=new PermissionsService({findOne:assert.fail,save:assert.fail});
  const valid={...scope,level:levels[0]};
  const invalid={...scope,serviceId:'other',level:'unknown-level'};
  await assert.rejects(svc.upsert('alice','other',invalid.level),{status:400});
  await assert.rejects(svc.batchUpsert('alice',[valid,invalid]),{status:400});
  await assert.rejects(svc.batchUpsertItems([valid,invalid]),{status:400});
});
