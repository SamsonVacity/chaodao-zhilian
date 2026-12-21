const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('reset clears hidden renewal state in the same user save without changing another account', async()=>{
  const rows=new Map(['alice','bob'].map(id=>[id,{id,role:'user',isActive:true,refreshToken:'synthetic'}]));
  let writes=0;
  const repo={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async({where,lock})=>{
      assert.equal(lock.mode,'pessimistic_write');
      const {refreshToken,...visible}=rows.get(where.id);
      return visible;
    },
    save:async row=>{writes++;return Object.assign(rows.get(row.id),row)},
  };
  const service=new UsersService({manager:{transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})}},{});
  const fixture='a'.repeat(32)+':'+ 'b'.repeat(128);
  await service.update('alice',{password:fixture});
  assert.equal(writes,1);
  assert.equal(rows.get('alice').refreshToken,null);
  assert.equal(rows.get('alice').password,fixture);
  assert.equal(rows.get('bob').refreshToken,'synthetic');
  assert.equal(rows.get('bob').password,undefined);
});
