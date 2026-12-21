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
    try{return await run({getRepository:()=>Object.assign(tx,{query:async()=>[]})})}finally{release?.()}
  }};
  const service=new UsersService({manager},{});
  const result=await Promise.allSettled([service.updateStatus('a',false),service.remove('b')]);
  assert.equal(result.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(result.find(r=>r.status==='rejected').reason.status,409);
  assert.equal([...rows.values()].filter(r=>r.isActive).length,1);
});

test('target row lock precedes profile and lifecycle writes; missing targets never enter a transaction',async()=>{
  const events=[];
  const state={id:'member',role:'user',isActive:true,refreshToken:'synthetic'};
  const manager={transaction:async(mode,run)=>{
    assert.equal(mode,'READ COMMITTED');
    let locked=false;
    const tx={
      createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>{events.push('admins');return []}}),
      findOne:async({where,lock})=>{
        assert.deepEqual(where,{id:state.id});assert.equal(lock.mode,'pessimistic_write');
        locked=true;events.push('target');return {...state};
      },
      save:async row=>{assert.ok(locked);events.push('save');return Object.assign(state,row)},
      softRemove:async()=>{assert.ok(locked);events.push('remove')},
    };
    return run({getRepository:()=>Object.assign(tx,{query:async()=>[]})});
  }};
  const service=new UsersService({manager,findOne:assert.fail,save:assert.fail},{});
  for(const action of ['disable','enable','changeRole','delete']){
    const report=await service.batchAction([null,undefined,'',' '],action,'user');
    assert.equal(report.failed,4);
  }
  assert.deepEqual(events,[]);
  await service.updateStatus('member',false);
  await service.update('member',{nickname:'edited'});
  assert.equal(state.isActive,false);assert.equal(state.refreshToken,null);assert.equal(state.nickname,'edited');
  await service.remove('member');
  assert.deepEqual(events,['admins','target','save','target','save','admins','target','save','remove']);
});

test('a delayed profile edit cannot acquire new role or status changes after validation',async()=>{
  const stored={id:'target',role:'admin',isActive:true,nickname:'initial'};
  const gate=Promise.withResolvers();
  const repo={findOne:async()=>({...stored}),save:async row=>Object.assign(stored,row)};
  const manager={transaction:async(_,run)=>{await gate.promise;return run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})}};
  const service=new UsersService({manager},{});
  const edit={nickname:'updated'};
  const pending=service.update('target',edit);
  edit.role='user';edit.isActive=false;edit.nickname='late';
  gate.resolve();
  await pending;
  assert.deepEqual(stored,{id:'target',role:'admin',isActive:true,nickname:'updated'});
});
