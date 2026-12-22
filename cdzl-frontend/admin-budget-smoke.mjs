import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'budget-admin-'))
const entry=`import {createApp,h,ref} from 'vue';import {createPinia} from 'pinia';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import Panel from './components/ResourceBudgetPanel.vue';const owner=ref('a');window.select=x=>owner.value=x;createApp({render:()=>h(Panel,{owner:owner.value,username:'fixture'})}).use(createPinia()).use(ElementPlus).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'budget-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0],writes=[]
  const resource='storage_bytes',capacity='9007199254740997'
  const state={resource,capacity,revision:'1',period:'lifetime'}
  let reviews=0,backfillPreviews=0,backfillRuns=0
  const recoverWrites=[]
  const orphanName='asset-01234567-89ab-cdef-0123-456789abcdef.png'
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==new URL(base).origin)return r.abort()
    if(req.method()==='GET' && u.pathname.endsWith('/meme-storage-review')){
      reviews++
      const owner=reviews<4?'a':'b'
      return r.fulfill({json:{code:200,data:{owner,registeredFiles:'2',knownBytes:'9007199254740999',
        settledBytes:'9007199254740999',unknownSizes:owner==='a'?'1':'0',unmeteredFiles:owner==='a'?'2':'0',
        unmeteredBytes:owner==='a'?'32':'0',unmatchedCharges:'0',conflicts:'0'}}})
    }
    if(req.method()==='POST' && u.pathname.endsWith('/meme-storage-review/backfill')){
      const body=req.postDataJSON()
      if(body?.dryRun===true){
        backfillPreviews++
        return r.fulfill({json:{code:200,data:{dryRun:true,count:2,totalBytes:'32',remaining:'100',fits:true,
          candidates:[{operationId:'asset:a.png',bytes:'12'},{operationId:'asset:b.png',bytes:'20'}]}}})
      }
      if(body?.confirm===true){
        backfillRuns++
        return r.fulfill({json:{code:200,data:{dryRun:false,charged:2,totalBytes:'32'}}})
      }
      return r.fulfill({status:400,json:{message:'confirm required'}})
    }
    if(req.method()==='GET' && u.pathname.endsWith('/meme-storage-orphans')){
      return r.fulfill({json:{code:200,data:{count:1,items:[{name:orphanName,sizeBytes:17}]}}})
    }
    const recover=u.pathname.match(/^\/api\/v1\/admin\/resource-budgets\/([ab])\/meme-storage-review\/recover$/)
    if(recover && req.method()==='PUT'){
      const body=req.postDataJSON()
      recoverWrites.push([recover[1],body])
      return r.fulfill({json:{code:200,data:{owner:recover[1],fileName:body.fileName,id:'recovered',changed:true}}})
    }
    const match=u.pathname.match(/^\/api\/v1\/admin\/resource-budgets\/([ab])(?:\/storage_bytes)?$/)
    if(match){
      const owner=match[1]
      if(req.method()==='PUT'){
        writes.push([owner,req.postDataJSON()])
        if(writes.length>1)return r.fulfill({status:409,json:{message:'conflict'}})
        Object.assign(state,{capacity:'0',revision:'2'})
        return r.fulfill({json:{code:200,data:{owner,...state,changed:true}}})
      }
      const changes=writes.length?[{...state,actorId:'admin',previousCapacity:capacity,reason:'fixture-change',changedAt:new Date().toISOString()}]:[]
      return r.fulfill({json:{code:200,data:{owner,budgets:[state,{resource:'drama_video',capacity:'5',period:'daily',revision:'1'}],changes}}})
    }
    if(req.method()==='GET'&&(u.pathname==='/'||u.pathname.startsWith('/assets/')))return r.continue()
    return r.abort()
  })
  await page.goto(base)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  const review=async value=>{
    await click('调整存储空间（字节）')
    assert.equal(await page.locator('select').count(),0)
    await page.getByPlaceholder('非负整数').fill(value)
    await page.getByPlaceholder('必填，记录在调整历史中').fill('fixture-change')
    await click('核对调整')
  }
  await page.getByText('9,007,199,254,740,997',{exact:true}).waitFor()
  assert.equal(reviews,0)
  await click('恢复素材登记')
  await page.getByText(/素材已恢复登记/).waitFor()
  assert.deepEqual(recoverWrites,[['a',{fileName:orphanName,sizeBytes:17}]])
  await click('核对表情存储');await page.getByText(/存在待核实记录/).waitFor()
  assert.equal(await page.getByText('9,007,199,254,740,999',{exact:true}).count(),2)
  await click('补记未计量用量')
  await page.getByText(/确认补记 2 个文件，共 32 字节/).waitFor()
  assert.equal(await page.getByText(/补记后可用余额：68 字节/).count(),1)
  await click('确认补记')
  await page.getByText(/已补记 2 个文件，共 32 字节/).waitFor()
  assert.deepEqual([backfillPreviews,backfillRuns],[1,1])
  await review('0');await page.evaluate(()=>window.select('b'))
  await page.getByText('9,007,199,254,740,997',{exact:true}).waitFor()
  await click('核对表情存储');await page.getByText(/未能核对当前账号/).waitFor()
  assert.equal(await page.locator('dd').count(),0)
  await click('核对表情存储');await page.getByText(/未发现差异/).waitFor()
  assert.equal(writes.length,0);await review('0');await click('确认保存')
  await page.getByText('已保存并核对最新预算').waitFor()
  await page.getByText(/操作人 admin/).waitFor()
  assert.deepEqual(writes,[['b',{capacity:'0',period:'lifetime',revision:'1',reason:'fixture-change'}]])
  await click('调整短剧视频次数')
  await page.getByLabel('额度周期').selectOption('monthly')
  await page.getByPlaceholder('必填，记录在调整历史中').fill('period-only')
  await click('核对调整');await page.getByText(/5 每日 → 5 每月/).waitFor();await click('取消')
  await review('10');await click('确认保存');await page.getByText(/预算已被其他管理员修改/).waitFor()
  assert.equal(writes.length,2);assert.equal(writes[1][1].revision,'2')
  console.log('budget precision, switch, confirmation, history, stale revision, orphan recovery and storage backfill PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
