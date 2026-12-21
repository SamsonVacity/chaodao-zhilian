const {test}=require('node:test');
const assert=require('node:assert/strict');
const {JwtStrategy}=require('./src/auth/strategies/jwt.strategy');
const {AccountActivity}=require('./src/auth/account-activity');
const {UsersService}=require('./src/users/users.service');

test('post-verification strategy rejects revoked and missing device rows across reactivation',async()=>{
  const alice={id:'alice',username:'a',role:'user',isActive:true};
  const bob={id:'bob',username:'b',role:'user',isActive:true};
  const sessions=new Map([['alice:first',true],['alice:second',true],['bob:third',true]]);
  const tx={
    createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async({where})=>({...where.id==='alice'?alice:bob}),save:async row=>Object.assign(alice,row),
    query:async(sql,[owner,sid])=>{
      if(sql.startsWith('UPDATE account_browser_sessions')){
        for(const k of sessions.keys())if(k.startsWith(owner+':'))sessions.set(k,false);
        return [];
      }
      assert.match(sql,/^SELECT revoked_at IS NULL/);
      const key=owner+':'+sid;
      return sessions.has(key)?[{active:sessions.get(key)}]:[];
    },
  };
  tx.manager={transaction:async(_,run)=>run({getRepository:()=>tx})};
  const usersService=new UsersService(tx,{});
  const strategy=Object.assign(Object.create(JwtStrategy.prototype),{usersService,activity:new AccountActivity(tx),tokenBlacklist:{isFamilyRevoked:()=>false}});
  const validate=(sub,sid)=>strategy.validate({sub,sid,tokenUse:'access'});
  assert.equal((await validate('alice','first')).id,'alice');
  await assert.rejects(validate('alice','missing'),{status:401});
  await usersService.updateStatus('alice',false);
  await assert.rejects(validate('alice','first'),{status:401});
  await usersService.updateStatus('alice',true);
  for(const sid of ['first','second'])await assert.rejects(validate('alice',sid),{status:401});
  assert.equal((await validate('bob','third')).id,'bob');
  sessions.set('alice:new',true);
  assert.equal((await validate('alice','new')).id,'alice');
});
