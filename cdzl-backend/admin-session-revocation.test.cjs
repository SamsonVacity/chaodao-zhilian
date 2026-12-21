const {test}=require('node:test');
const assert=require('node:assert/strict');
const {UsersService}=require('./src/users/users.service');
const {AccountActivity}=require('./src/auth/account-activity');

test('account changes revoke old devices for only that owner, including across restoration',async()=>{
  for(const action of ['disable','role','binding','password','delete','restore']){
    let row={id:'alice',role:'user',isActive:action!=='restore'};
    const devices=[['alice','one',false],['alice','two',false],['bob','three',false],['alice','old',true]];
    const tx={createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
      findOne:async()=>({...row}),save:async data=>row={...data},softRemove:async()=>{},
      async query(sql,args){
        assert.match(sql,/UPDATE account_browser_sessions SET revoked_at = CURRENT_TIMESTAMP\s+WHERE user_id = \$1 AND revoked_at IS NULL$/);
        assert.deepEqual(args,['alice']);
        for(const device of devices)if(device[0]===args[0]&&!device[2])device[2]=true;
      }};
    const svc=new UsersService({manager:{transaction:async(_,run)=>run({getRepository:()=>tx})}},{});
    if(action!=='restore'){
      await svc.update('alice',{nickname:'fixture'});
      assert.equal(devices[0][2],false);
    }
    if(action==='delete')await svc.remove('alice');
    if(action==='role')await svc.updateRole('alice','maintainer');
    if(action==='binding')await svc.updateRoleByRoleId('alice','other');
    if(action==='password')await svc.update('alice',{password:'a'.repeat(32)+':'+'b'.repeat(128)});
    if(action==='disable')await svc.updateStatus('alice',false);
    if(action==='restore'||action==='disable')await svc.updateStatus('alice',true);
    const activity=new AccountActivity({query:async(_,args)=>devices.filter(d=>d[0]===args[0]&&d[1]===args[1]).map(d=>({active:!d[2]}))});
    for(const id of ['one','two','old'])assert.equal(await activity.state('alice',id),'inactive',action);
    assert.equal(await activity.state('bob','three'),'active');
  }
});

test('a session write failure aborts the enclosing account transaction',async()=>{
  let committed=false;
  const tx={createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async()=>({id:'alice',role:'user',isActive:true}),save:async x=>x,query:async()=>{throw Error('fixture unavailable')}};
  const svc=new UsersService({manager:{transaction:async(_,run)=>{await run({getRepository:()=>tx});committed=true}}},{});
  await assert.rejects(svc.updateStatus('alice',false),/fixture unavailable/);
  assert.equal(committed,false);
});

test('ordinary suspended profile edits keep renewal disabled without a repeated session write',async()=>{
  const row={id:'fixture',isActive:false,role:'user',refreshToken:'synthetic'};
  const tx={findOne:async()=>({...row}),save:async data=>Object.assign(row,data),query:assert.fail};
  const svc=new UsersService({manager:{transaction:async(_,run)=>run({getRepository:()=>tx})}},{});
  await svc.update('fixture',{nickname:'updated'});
  assert.equal(row.nickname,'updated');
  assert.equal(row.isActive,false);
  assert.equal(row.refreshToken,null);
});
