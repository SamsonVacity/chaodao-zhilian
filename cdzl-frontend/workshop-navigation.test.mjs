import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorkshopNavigation, workshopForView } from './src/api/workshop-access.ts'
import { createMemoryHistory, createRouter } from 'vue-router'

test('Vue Router enforces effective workshop access for deep links without affecting unrelated routes', async () => {
  const route = (path, name) => ({ path, component: {name, render:()=>null}, meta: {workshop:workshopForView(name)} })
  const router = createRouter({history:createMemoryHistory(), routes:[route('/','HomeView'),route('/demo/:id','DramaWorkbenchView'),route('/studio','MemeStudioView')]})
  let summary={drama:'read',meme:'denied'}
  const guard=createWorkshopNavigation(async()=>summary)
  router.beforeEach(to=>guard(to.meta.workshop,()=> 'alice'))
  await router.push('/demo/1?tab=source')
  assert.equal(router.currentRoute.value.fullPath,'/demo/1?tab=source')
  await router.push('/studio?access=write')
  assert.equal(router.currentRoute.value.path,'/')
  assert.equal(router.currentRoute.value.query.access,'denied')
  summary={drama:'denied',meme:'write'}
  await router.push('/studio')
  assert.equal(router.currentRoute.value.path,'/studio')
  await router.push('/demo/1')
  assert.equal(router.currentRoute.value.path,'/')
})

test('failed lookups, logout and navigation supersession never grant entry', async()=>{
  let owner='alice'
  const pending=Promise.withResolvers()
  const check=createWorkshopNavigation(()=>pending.promise)
  const obsolete=check('drama',()=>owner)
  owner='bob'
  pending.resolve({drama:'write'})
  assert.equal(await obsolete,false)
  const offline=createWorkshopNavigation(async()=>{throw Error('offline')})
  assert.equal((await offline('meme',()=>owner)).query.access,'unavailable')
  assert.equal(await offline('meme',()=>null),false)
  assert.equal(await offline(undefined,()=>null),true)
})
