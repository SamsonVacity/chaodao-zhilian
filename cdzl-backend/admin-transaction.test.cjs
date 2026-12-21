const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('a disable and a concurrent deletion serialize before reading active administrator count',async()=>{
  const rows=new Map(['a','b'].map(id=>[id,{id,role:'admin',isActive:true}]));
  let tail=Promise.resolve();
  const manager={async transaction(isolation,run){
    assert.equal(isolation,'READ COMMITTED');
    let locked=false,release;
    const tx={
      createQueryBuilder:()=>({select(){return this},where(_,params){assert.deepEqual(params,{role:'admin',active:true});return this},
        orderBy(col,dir){assert.equal(col,'u.id');assert.equal(dir,'ASC');return this},
        setLock(mode){assert.equal(mode,'pessimistic_write');return this},
        async getMany(){const previous=tail;tail=new Promise(resolve=>{release=resolve});await previous;locked=true;return []}}),
      findOne:async({where})=>{assert(locked);return {...rows.get(where.id)}},
      count:async()=>{assert(locked);return [...rows.values()].filter(r=>r.isActive).length},
      save:async row=>rows.set(row.id,row),softRemove:async row=>rows.delete(row.id),
    };
    try{return await run({getRepository:()=>tx})}finally{release?.()}
  }};
  const service=new UsersService({manager},{});
  const result=await Promise.allSettled([service.updateStatus('a',false),service.remove('b')]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result.find(r=>r.status==='rejected').reason.status,409);
  assert.equal([...rows.values()].filter(r=>r.isActive).length,1);
});
