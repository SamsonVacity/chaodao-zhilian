const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AuthService } = require('./src/auth/auth.service');
const { UnauthorizedException } = require('@nestjs/common');
function fixture(state, renewed = true) {
  const calls = [];
  const payload = {sub:'owner',sid:'family',tokenUse:'refresh'};
  const service = new AuthService(
    {findById:async()=>({id:'owner',isActive:true})},
    {verify:()=>payload, sign:()=> 'fixture', decode:()=>({exp:4102444800})},
    {log: async()=>{}}, {},
    {isFamilyRevoked:()=>false,isBlacklisted:()=>false,add:()=>{},revokeFamily:()=>{}}, {}, {},
    {state:async()=>state,renew:async(...args)=>{calls.push(['renew',...args]);return renewed},
      start:async(...args)=>calls.push(['start',...args]),end:async(...args)=>calls.push(['end',...args])});
  return {service,calls,payload};
}
test('refresh extends a live family but never re-registers a removed session', async()=>{
  const live=fixture('active');
  await live.service.refreshToken('fixture');
  assert.deepEqual(live.calls,[['renew','owner','family',new Date(4102444800000)]]);
  const removed=fixture('missing');
  await assert.rejects(removed.service.refreshToken('fixture'),UnauthorizedException);
  assert.deepEqual(removed.calls,[]);
});
test('inactive and concurrent revocation reject rotation; never reinsert', async()=>{
  for(const state of ['active','inactive']) {
    const {service,calls}=fixture(state,false);
    await assert.rejects(service.refreshToken('fixture'),UnauthorizedException);
    assert(!calls.some(([op])=>op==='start'));
  }
});
test('MFA challenge cannot create a session via refresh',async()=>{
  const {service,payload,calls}=fixture('missing');
  delete payload.tokenUse; payload.purpose='mfa';
  await assert.rejects(service.refreshToken('fixture'),UnauthorizedException);
  assert.deepEqual(calls,[]);
});
test('logout persists only the verified account family',async()=>{
  const {service,calls,payload}=fixture('active');payload.tokenUse='access';
  await service.logout('owner',undefined,undefined,'fixture');
  await service.logout('different',undefined,undefined,'fixture');
  assert.deepEqual(calls,[['end','owner','family']]);
});
