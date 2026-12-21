const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('partial account edits preserve locked fields, while suspension overrides submitted renewal data',async()=>{
  const row={id:'member',role:'user',roleId:'original',isActive:true,refreshToken:'synthetic'};
  const repo={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async()=>({...row}),save:async value=>Object.assign(row,value),
  };
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  const service=new UsersService(repo,{});
  await service.update('member',{nickname:'updated',isActive:undefined,role:undefined,roleId:undefined});
  assert.equal(row.nickname,'updated');assert.equal(row.role,'user');assert.equal(row.roleId,'original');
  assert.equal(row.isActive,true);assert.equal(row.refreshToken,'synthetic');
  await service.update('member',{isActive:false,refreshToken:'discard'});
  assert.equal(row.isActive,false);assert.equal(row.refreshToken,null);
  await service.update('member',{isActive:true,refreshToken:'discard'});
  assert.equal(row.isActive,true);assert.equal(row.refreshToken,null);
});
