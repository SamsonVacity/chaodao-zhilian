import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'grant-audit-'))
const entry=`import {createApp,h,ref} from 'vue';import {createPinia} from 'pinia';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import History from './components/WorkshopGrantHistory.vue';const id=ref('alice');window.select=id2=>id.value=id2;createApp({render:()=>h(History,{userId:id.value})}).use(createPinia()).use(ElementPlus).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'audit-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0]
  const row={id:'1',targetUserId:'alice',app:'drama',operatorName:'Fixture',action:'update',before:{level:'read'},after:{level:'write'},outcome:'write_completed',status:'success',createdAt:new Date().toISOString()}
  let data=[row]
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==new URL(base).origin||req.method()!=='GET')return r.abort()
    if(u.pathname.startsWith('/api/v1/admin/audit/workshops/'))return r.fulfill({json:{code:200,data}})
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    return r.abort()
  })
  await page.goto(base)
  await page.getByText(/变更前：仅可查看 · 变更后：可创作/).waitFor()
  const filter=page.getByLabel('筛选授权记录')
  await filter.selectOption('meme')
  await page.getByText('最近记录中没有符合条件的变更').waitFor()
  await filter.selectOption('drama')
  assert.equal(await page.locator('article').count(),1)
  await filter.selectOption('errors')
  await page.evaluate(()=>window.select('bob'))
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('article').count(),0)
  const refresh=page.getByRole('button',{name:'刷新记录',exact:true})
  data=[]
  await refresh.click()
  await page.getByText('暂无工坊授权变更记录').waitFor()
  data=[{...row,targetUserId:'bob',action:'revoke',requestedLevel:null,after:null,status:'failure',outcome:'write_error'}]
  await refresh.click()
  await page.getByText('写入失败 · 请求失败',{exact:true}).waitFor()
  assert.equal(await filter.inputValue(),'all')
  await filter.selectOption('errors')
  assert.equal(await page.locator('article').count(),1)
  await page.getByText(/申请：撤销授权/).waitFor()
  data=[{...row,targetUserId:'bob',requestedLevel:'unknown',before:null,after:null,status:'failure',outcome:'snapshot_error'}]
  await refresh.click()
  await page.getByText('变更前：未知 · 申请：未知',{exact:true}).waitFor()
  assert.equal(await page.getByText(/未授权/).count(),0)
  console.log('unknown grant and explicit revocation remain distinct PASS')
  assert.equal(await page.getByText(/变更后：/).count(),0)
  console.log('grant history, target isolation, retry, empty and failed writes PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
