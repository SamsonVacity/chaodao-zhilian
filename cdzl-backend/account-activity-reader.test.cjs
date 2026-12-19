const {test} = require('node:test');
const assert = require('node:assert/strict');
const {randomUUID} = require('node:crypto');
const {AccountActivityReader} = require('./src/auth/account-activity-reader');
const user = {id:'owner',sid:randomUUID()};

test('invalid identity and pagination fail before any query', async () => {
  const reader = new AccountActivityReader({});
  await assert.rejects(reader.history(null), {status:401});
  await assert.rejects(reader.sessions({}), {status:401});
  for (const [p,l] of [['0','1'],['2.1','5'],['100001','1'],['1','51'],[['1'],'5'],['1',''],[' 2','5']]) {
    await assert.rejects(reader.history(user,p,l), {status:400});
  }
});

test('history uses guarded id, bounded defaults and an explicit projection', async () => {
  const reader = new AccountActivityReader({history:async (...args)=>{
    assert.deepEqual(args,['owner',1,20]);
    return {page:1,limit:20,hasMore:false,items:[{id:'event',result:'success',family_id:'internal',token:'internal'}]};
  }});
  const result = await reader.history(user);
  assert.equal(result.items[0].id,'event');
  assert.doesNotMatch(JSON.stringify(result), /internal/);
});

test('legacy callers can read but cannot revoke; internal family never leaves the boundary', async () => {
  const reader = new AccountActivityReader({sessions:async (id,sid)=>{
    assert.equal(id,user.id);
    return [{id:'public',current:!!sid,family_id:'internal',hash:'internal'}];
  }});
  const legacy = {id:user.id};
  assert.equal((await reader.sessions(legacy)).canRevoke,false);
  await assert.rejects(reader.revoke(legacy,randomUUID(),assert.fail),{status:401});
  const response = await reader.sessions(user);
  assert.equal(response.canRevoke,true);
  assert.doesNotMatch(JSON.stringify(response),/internal/);
});

test('only a successful owner-scoped revoke invalidates the returned family', async () => {
  const target = randomUUID(); const family = randomUUID(); const seen=[];
  const reader = new AccountActivityReader({revokeOther:async (id,sid,selector)=>{
    assert.equal(id,user.id);assert.equal(sid,user.sid);return selector===target?family:null;
  }});
  await assert.rejects(reader.revoke(user,'bad',assert.fail),{status:400});
  await assert.rejects(reader.revoke(user,randomUUID(),assert.fail),{status:404});
  assert.deepEqual(await reader.revoke(user,target,id=>seen.push(id)),{revoked:true});
  assert.deepEqual(seen,[family]);
});
