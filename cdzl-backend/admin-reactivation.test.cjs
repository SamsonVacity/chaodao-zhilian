const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('reactivation clears legacy renewal state even if the field is not selected',async()=>{
  const rows=new Map(['direct','generic','batch','active'].map(id=>[id,{id,role:'user',isActive:id==='active',refreshToken:'synthetic'}]));
  const tx={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async({where})=>{const {refreshToken,...visible}=rows.get(where.id);return visible},
    save:async data=>Object.assign(rows.get(data.id),data),
  };
  const svc=new UsersService({manager:{transaction:async(_,run)=>run({getRepository:()=>Object.assign(tx,{query:async()=>[]})})}},{});
  await svc.updateStatus('direct',true);
  await svc.update('generic',{isActive:true});
  const batch=await svc.batchAction(['batch','active'],'enable');
  assert.equal(batch.succeeded,2);
  for(const id of ['direct','generic','batch']){
    assert.equal(rows.get(id).isActive,true);
    assert.equal(rows.get(id).refreshToken,null);
  }
  assert.equal(rows.get('active').refreshToken,'synthetic');
});
