import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'model-usage-'))
const entry=`import {createApp,h,ref} from 'vue';import {createPinia} from 'pinia';import Panel from './components/ModelUsagePanel.vue';const owner=ref('');window.select=x=>owner.value=x;createApp({render:()=>h(Panel,{owner:owner.value,key:owner.value||'self'})}).use(createPinia()).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'usage-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0]
  const now=new Date().toISOString()
  const report={
    available:true,
    totals:{requests:'12',succeeded:'10',tokenQuantity:'12345678901234567890',imageQuantity:'3',
      estimatedTokenQuantity:'40',unknownQuantityRequests:'1',ratedCost:'1.25',unknownCostRequests:'2',lastUsed:now},
    byModel:[{model:'mimo-v2',kind:'chat',unit:'tokens',requests:'9',succeeded:'9',
      quantity:'12345678901234567890',estimatedQuantity:'40',unknownQuantityRequests:'1',
      ratedCost:'1.2',unknownCostRequests:'1',lastUsed:now}],
    byApp:[{app:'drama',requests:'9',succeeded:'9',quantity:'999',estimatedQuantity:'40',
      unknownQuantityRequests:'1',ratedCost:'1.2',unknownCostRequests:'1',lastUsed:now}],
    recent:[{id:'e1',app:'drama',taskRef:'job-1',model:'mimo-v2',kind:'chat',unit:'tokens',
      success:true,quantity:'10',source:'reported',ratedCost:'0.1',createdAt:now}],
  }
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==new URL(base).origin||req.method()!=='GET')return r.abort()
    if(u.pathname.endsWith('/usage/me'))return r.fulfill({json:{code:200,data:report}})
    if(u.pathname.endsWith('/usage/by-owner')){
      const owner=u.searchParams.get('owner')
      if(owner==='b')return r.fulfill({json:{code:200,data:{available:false,totals:{requests:'0'},byModel:[],byApp:[],recent:[]}}})
      if(owner==='c')return r.fulfill({json:{code:200,data:{available:true,totals:{requests:'-1'},byModel:[],byApp:[],recent:[]}}})
      return r.fulfill({json:{code:200,data:report}})
    }
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    return r.abort()
  })
  await page.goto(base)
  await page.getByText('12,345,678,901,234,567,890').first().waitFor()
  assert.equal(await page.getByText('12,345,678,901,234,567,890').count(),2)
  await page.getByText('上游报告').waitFor()
  await page.getByText('我的模型用量').waitFor()
  await page.evaluate(()=>window.select('a'))
  await page.getByText('模型用量 · 目标账号').waitFor()
  await page.evaluate(()=>window.select('b'))
  await page.getByText('模型用量账本尚未启用').waitFor()
  await page.evaluate(()=>window.select('c'))
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('table').count(),0)
  await page.evaluate(()=>window.select(''))
  await page.getByText('我的模型用量').waitFor()
  assert.equal(await page.getByText('12,345,678,901,234,567,890').count(),2)
  console.log('model usage totals, self, admin, unavailable, invalid and account switch PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
