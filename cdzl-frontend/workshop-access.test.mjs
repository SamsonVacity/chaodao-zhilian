import { test } from 'node:test'
import assert from 'node:assert/strict'
import { parseWorkshopAccess, canOpen, canCreate, fetchWorkshopAccess } from './src/api/workshop-access.ts'
const drama = { app:'drama', configured:true, level:'read', canRead:true, canWrite:false }
const meme = { app:'meme', configured:true, level:'write', canRead:true, canWrite:true }
test('plain and wrapped summaries keep read, write and application admin distinct',()=>{
  for(const raw of [[drama,meme],{data:[meme,drama]}]) {
    const result=parseWorkshopAccess(raw)
    assert.deepEqual(result,{drama:'read',meme:'write'})
    assert.equal(canOpen(result.drama),true)
    assert.equal(canCreate(result.drama),false)
    assert.equal(canCreate(result.meme),true)
  }
  assert.equal(parseWorkshopAccess([{...meme,level:'admin'}]).meme,'admin')
})
test('revocation and missing configuration are distinct from inconsistent responses',()=>{
  const revoked={...drama,level:null,canRead:false}
  assert.deepEqual(parseWorkshopAccess([revoked,{...revoked,app:'meme',configured:false}]),{drama:'denied',meme:'unconfigured'})
  for(const raw of [null,{},[],[drama,drama],[{...drama,canWrite:true}],[{...drama,level:'unknown'}]]) {
    const state=parseWorkshopAccess(raw).drama
    assert.equal(state,'unavailable')
    assert.equal(canOpen(state),false)
  }
  assert.equal(parseWorkshopAccess([drama,drama,meme]).meme,'write')
})
test('cancelled account switches do not initiate a permission lookup',async()=>{
  await assert.rejects(fetchWorkshopAccess(AbortSignal.abort()),{name:'AbortError'})
})

test('superseded access responses cannot restore stale grants after switching or logout', async () => {
  const { createWorkshopAccessReader } = await import('./src/api/workshop-access.ts')
  const requests = []
  const reader = createWorkshopAccessReader(signal => new Promise((resolve,reject)=>requests.push({signal,resolve,reject})))
  const first = reader.read('alice')
  const second = reader.read('bob')
  assert.equal(requests[0].signal.aborted,true)
  requests[0].resolve(parseWorkshopAccess([meme]))
  assert.equal(await first,null)
  reader.clear()
  assert.equal(requests[1].signal.aborted,true)
  requests[1].resolve(parseWorkshopAccess([drama]))
  assert.equal(await second,null)
  assert.equal(await reader.read(null),null)
  assert.equal(requests.length,2)
  const third = reader.read('bob')
  requests[2].reject(new Error('offline'))
  assert.deepEqual(await third,{drama:'unavailable',meme:'unavailable'})
})

test('admin changes send only explicit grades and verify effective grants without optimistic success', async () => {
  const { adminWorkshopClient } = await import('./src/api/workshop-access.ts')
  const user='30000000-1234-4000-8000-123456789abc'
  const calls=[]
  const pending=Promise.withResolvers()
  const api=adminWorkshopClient({
    get:async url=>{assert.equal(url,`/admin/workshop-access/${user}`);return [drama,meme]},
    put:async(url,body)=>{calls.push([url,body]);return pending.promise},
  })
  assert.equal((await api.inspect(user)).drama,'read')
  await assert.rejects(api.inspect(''),TypeError)
  await assert.rejects(api.change(user,'meme',undefined),TypeError)
  await assert.rejects(api.change(user,'other',null),TypeError)
  const first=api.change(user,'meme',null)
  await assert.rejects(api.change(user,'meme','write'),/正在保存/)
  pending.resolve({data:[drama,{...meme,level:null,canRead:false,canWrite:false}]})
  assert.equal((await first).effective,true)
  assert.equal((await api.change(user,'meme','admin')).effective,false)
  assert.deepEqual(calls,[[`/admin/workshop-access/${user}/meme`,{level:null}],[`/admin/workshop-access/${user}/meme`,{level:'admin'}]])
})
