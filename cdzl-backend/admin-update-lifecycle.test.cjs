const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');
function fixture(role='admin',active=true,count=1){
  const row={id:'target',role,roleId:'original',isActive:active,refreshToken:'synthetic'};
  const service=new UsersService(withTransaction({findOne:async()=>({...row}),count:async()=>count,save:async data=>Object.assign(row,data)}),{});
  return {service,row};
}
test('generic edits and batch role changes preserve the last enabled administrator',async()=>{
  const {service,row}=fixture();
  for(const data of [{isActive:false},{role:'user'},{roleId:'replacement'},{role:'unknown'},{isActive:null},{deletedAt:new Date()},{id:'other'}]){
    await assert.rejects(service.update(row.id,data),{status:409});
  }
  const result=await service.batchAction([row.id],'changeRole','other-role');
  assert.equal(result.failed,1);
  assert.equal(row.roleId,'original');
  assert.equal(row.refreshToken,'synthetic');
});
test('role transitions and suspension clear renewal state, profile edits do not',async()=>{
  for(const change of [s=>s.updateRole('target','user'),s=>s.updateRoleByRoleId('target','changed'),s=>s.updateStatus('target',false)]){
    const {service,row}=fixture('admin',true,2);
    await service.update(row.id,{nickname:'new'});
    assert.equal(row.refreshToken,'synthetic');
    await change(service);
    assert.equal(row.refreshToken,null);
    await service.updateStatus(row.id,true);
    assert.equal(row.refreshToken,null);
  }
  const {service,row}=fixture('admin',false);
  await service.updateRole(row.id,'user');
  assert.equal(row.role,'user');
});

function withTransaction(repo) {
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  repo.createQueryBuilder=()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]});
  return repo;
}
