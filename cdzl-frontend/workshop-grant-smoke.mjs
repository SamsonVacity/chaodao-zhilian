import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build, preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'grant-panel-'))
const first='30000000-1234-4000-8000-123456789abc',second='40000000-1234-4000-8000-123456789abc'
const entry=`import {createApp,ref,h} from 'vue';import {createPinia} from 'pinia';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import Panel from './components/WorkshopGrantPanel.vue';const id=ref('${first}');window.selectTarget=x=>id.value=x;window.refreshes=0;createApp({render:()=>h(Panel,{userId:id.value,displayName:'同名',onWriteSettled:()=>window.refreshes++})}).use(createPinia()).use(ElementPlus).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'grant-panel',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0], writes=[]
  let firstLevel='read'
  await page.route('**/*',route=>{
    const r=route.request(),u=new URL(r.url())
    if(u.origin!==new URL(base).origin)return route.abort()
    if(r.method()==='GET'&&(u.pathname==='/'||u.pathname.startsWith('/assets/')))return route.continue()
    if(!u.pathname.startsWith('/api/v1/admin/workshop-access/'))return route.abort()
    if(r.method()==='PUT')writes.push([u.pathname,r.postDataJSON()])
    const level=r.method()==='PUT'?r.postDataJSON().level:u.pathname.endsWith(first)?firstLevel:'write'
    return route.fulfill({json:{code:200,data:[{app:'drama',configured:true,level,canRead:!!level,canWrite:level==='write'},{app:'meme',configured:false,level:null,canRead:false,canWrite:false}]}})
  })
  await page.goto(base,{waitUntil:'networkidle'})
  const picker=page.getByLabel('短剧工坊权限')
  await page.getByText('当前：仅可查看').waitFor()
  assert(await page.getByLabel('表情工坊权限').isDisabled())
  await picker.selectOption('admin')
  await page.getByText('放弃修改',{exact:true}).click()
  assert.equal(await picker.inputValue(),'read')
  assert.equal(writes.length,0)
  await picker.selectOption('write');await page.getByText('调整',{exact:true}).first().click()
  await page.getByText('取消',{exact:true}).click()
  assert(await page.getByRole('button',{name:'刷新'}).isDisabled())
  await page.getByText('调整',{exact:true}).first().click()
  firstLevel=null
  await page.getByText('确认变更').click()
  await page.getByText(/权限已变化，本次未提交/).waitFor()
  assert.equal(writes.length,0)
  assert.equal(await picker.inputValue(),'denied')
  firstLevel='read'
  await page.getByRole('button',{name:'刷新'}).click()
  await page.getByText('当前：仅可查看').waitFor()
  await picker.selectOption('write')
  await page.getByText('调整',{exact:true}).first().click()
  await page.evaluate(id=>window.selectTarget(id),second)
  await page.getByText('当前：可创作').waitFor()
  assert.equal(await page.getByText('确认变更').count(),0)
  assert.equal(writes.length,0)
  await picker.selectOption('denied');await page.getByText('调整',{exact:true}).first().click()
  await page.getByText('确认变更').click();await page.getByText('当前：尚未授权').waitFor()
  assert.deepEqual(writes,[[`/api/v1/admin/workshop-access/${second}/drama`,{level:null}]])
  assert.equal(await page.evaluate(()=>window.refreshes),1)
  console.log('target change cancels confirmation, unconfigured app disabled, explicit revoke PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
