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
