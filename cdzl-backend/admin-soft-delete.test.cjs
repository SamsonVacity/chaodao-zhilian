const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('soft deletion suspends the account and clears renewal inside the removal transaction',async()=>{
  let stored={id:'fixture',isActive:true,role:'user',refreshToken:'synthetic'};
  let fail=true;
  const calls=[];
  const manager={async transaction(_,run){
    const row={...stored};
    const repo={
      createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
      findOne:async()=>({id:row.id,isActive:row.isActive,role:row.role}),
      save:async patch=>{calls.push('save');Object.assign(row,patch);return patch},
      softRemove:async()=>{
        assert.equal(row.refreshToken,null);
        assert.equal(row.isActive,false);
        calls.push('remove');
        if(fail)throw Error('synthetic removal failure');
        row.deletedAt=new Date();
      },
    };
    const result=await run({getRepository:()=>Object.assign(repo,{query:async()=>[]})});
    stored=row;
    return result;
  }};
  const service=new UsersService({manager},{});
  await assert.rejects(service.remove('fixture'),/synthetic removal failure/);
  assert.equal(stored.isActive,true);
  assert.equal(stored.refreshToken,'synthetic');
  fail=false;
  assert.deepEqual(await service.remove('fixture'),{deleted:true});
  assert.equal(stored.refreshToken,null);
  assert.equal(stored.isActive,false);
  assert.ok(stored.deletedAt);
  assert.deepEqual(calls,['save','remove','save','remove']);
});
