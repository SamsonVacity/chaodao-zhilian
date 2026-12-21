const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');

test('account edits redact internal fields without mutating persistence or hiding account status',async()=>{
  const state={id:'fixture',isActive:true,role:'user',nickname:'before',mfaEnabled:true,
    refreshToken:'synthetic',mfaSecret:'synthetic',mfaRecoveryCodes:'synthetic',mfaLastStep:123};
  const repo={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async()=>({...state}),save:async row=>Object.assign(state,row),
  };
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>Object.assign(repo,{query:async()=>[]})})};
  const svc=new UsersService(repo,{});
  const profile=await svc.update('fixture',{nickname:'after'});
  assert.equal(profile.nickname,'after');
  assert.equal(state.refreshToken,'synthetic');
  const disabled=await svc.updateStatus('fixture',false);
  assert.equal(disabled.isActive,false);
  assert.equal(state.refreshToken,null);
  const enabled=await svc.updateStatus('fixture',true);
  assert.equal(enabled.isActive,true);
  const changed=await svc.updateRole('fixture','maintainer');
  assert.equal(changed.role,'maintainer');
  const fixture='a'.repeat(32)+':'+ 'b'.repeat(128);
  const reset=await svc.update('fixture',{password:fixture});
  assert.equal(state.password,fixture);
  assert.equal(state.mfaSecret,'synthetic');
  for(const row of [profile,disabled,enabled,changed,reset]){
    const output=JSON.parse(JSON.stringify(row));
    assert.equal(output.id,'fixture');assert.equal(output.mfaEnabled,true);
    for(const field of ['password','refreshToken','mfaSecret','mfaRecoveryCodes','mfaLastStep']){
      assert.equal(row[field],undefined);assert.equal(Object.hasOwn(output,field),false);
    }
  }
});

test('account creation returns profile fields only and leaves stored authentication data intact',async()=>{
  let saved;
  const service=new UsersService({findOne:async()=>null,create:row=>({...row}),save:async row=>{saved={...row,id:'new-account'};return saved}},{});
  const fixture='a'.repeat(32)+':'+ 'b'.repeat(128);
  const created=await service.create({username:'fixture',email:'fixture@example.invalid',password:fixture,role:'user',isActive:true,mfaEnabled:false});
  assert.equal(created.id,'new-account');
  assert.equal(created.username,'fixture');
  assert.equal(created.isActive,true);
  assert.equal(created.password,undefined);
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(created)),'password'),false);
  assert.equal(saved.password,fixture);
});
