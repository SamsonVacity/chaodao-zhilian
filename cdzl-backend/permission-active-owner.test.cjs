const {test}=require('node:test');
const assert=require('node:assert/strict');
const {PermissionsService}=require('./src/permissions/permissions.service');
test('disable, re-enable and soft delete affect the next decision without rewriting grants',async()=>{
  const account={isActive:true,deletedAt:null};
  const grant=Object.freeze({userId:'alice',serviceId:'studio',level:'admin'});
  const svc=new PermissionsService({findOne:async({where,select})=>{
    assert.deepEqual(select,{userId:true,serviceId:true,level:true});
    assert.equal(where.user.deletedAt.type,'isNull');
    assert.equal(where.user.isActive,true);
    return account.isActive===where.user.isActive && account.deletedAt===null ? grant : null;
  }});
  const check=()=>svc.check('alice','studio','write');
  assert.equal((await check()).hasAccess,true);
  account.isActive=false;
  assert.deepEqual(await check(),{hasAccess:false,level:null});
  account.isActive=true;
  assert.equal((await check()).hasAccess,true);
  account.deletedAt=new Date();
  assert.equal((await check()).hasAccess,false);
});
