import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'balances-'))
const entry=`import {createApp,h,ref} from 'vue';import {createPinia} from 'pinia';import Panel from './components/ResourceBalances.vue';const owner=ref('a');window.select=x=>owner.value=x;createApp({render:()=>h(Panel,{owner:owner.value})}).use(createPinia()).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'balances-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0]
  const row={resource:'storage_bytes',capacity:'9007199254740997',reserved:'3',settled:'4',remaining:'9007199254740990'}
  let data=[row]
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==new URL(base).origin||req.method()!=='GET')return r.abort()
    if(u.pathname==='/api/v1/resources/me/balances'&&!u.search)return r.fulfill({json:{code:200,data}})
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    return r.abort()
  })
  await page.goto(base)
  await page.getByText('9,007,199,254,740,997',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true)
  data=[];await page.evaluate(()=>window.select('b'))
  await page.getByText('尚未配置个人资源额度').waitFor()
  assert.equal(await page.locator('article').count(),0)
  const refresh=page.getByRole('button',{name:'刷新额度'})
  data=[{...row,remaining:'-1'}];await refresh.click();await page.getByRole('alert').waitFor()
  data=[{...row,capacity:'5',remaining:'0'}];await refresh.click()
  await page.getByText('0',{exact:true}).waitFor()
  assert.equal(await page.getByRole('alert').count(),0)
  data=[{...row,capacity:'9',remaining:'9'}];await refresh.click()
  await page.getByRole('alert').waitFor()
  assert.equal(await page.locator('article').count(),0)
  console.log('reduced capacity clamps to zero; inconsistent remaining balance rejected PASS')
  data=[{...row,resource:'meme_generation',period:'daily',capacity:'9',remaining:'2'}];await refresh.click()
  await page.getByText(/每日（北京时间）/).waitFor()
  await page.getByText('表情生成次数').waitFor()
  await page.evaluate(()=>window.select(''))
  assert.equal(await page.locator('article').count(),0)
  console.log('exact storage, mobile layout, account switch, invalid data, retry and logout PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
