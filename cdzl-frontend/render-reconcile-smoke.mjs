// Isolated browser fixture: real component and HTTP client; only transport is replaced.
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const outDir = await mkdtemp(join(tmpdir(), 'cdzl-check-'))
const entry = `
import {createApp, h, ref} from 'vue'
import {createPinia} from 'pinia'
import axios from 'axios'
import './assets/styles/drama-theme.css'
const taskId='1234567812344abc8123456789abcdef'
const jobs=[{taskId,state:'acknowledged'},{taskId:'2234567812344abc8123456789abcdef',state:'unconfirmed'}]
const episode=ref('EP001')
window.changeEpisode=ep=>episode.value=ep
window.calls=[]
let registered=false
axios.defaults.adapter=config=>new Promise(resolve=>{
  window.calls.push([config.method,config.url,JSON.parse(config.data)])
  window.reply=state=>{
    if(state==='registered') registered=true
    resolve({config,headers:{},status:200,statusText:'OK',data:{code:200,data:{state}}})
  }
})
async function run(){
  const Panel=(await import('./components/drama/EpisodeRenders.vue')).default
  const readCatalog=async(projectId,ep)=>({items:registered&&ep==='EP001'?[{taskId,projectId,episode:ep,name:'clip-01_00001_.mp4'}]:[],unavailable:0,unreadableJobs:0,jobs:ep==='EP001'?jobs:[]})
  createApp({render:()=>h('div',{class:'drama-root','data-drama-theme':'dark'},[h(Panel,{writable:true,projectId:'demo',episode:episode.value,readCatalog})])}).use(createPinia()).mount('#app')
}
run()`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'render-check-fixture',enforce:'pre',
  transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry},
}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge',headless:true})
  const base=server.resolvedUrls.local[0]
  for(const width of [1440,390,320]) {
    const page=await browser.newPage({viewport:{width,height:800},serviceWorkers:'block'})
    page.setDefaultTimeout(5000)
    const errors=[]
    page.on('pageerror',e=>errors.push(e.name))
    await page.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url())
      if(req.method()==='GET' && u.origin===new URL(base).origin && (u.pathname==='/'||u.pathname.startsWith('/assets/')))return route.continue()
      return route.abort()
    })
    await page.goto(base,{waitUntil:'networkidle'})
    const button=page.locator('.job-list button')
    await button.waitFor()
    assert.equal(await button.count(),1)
    await page.getByText(/请勿重复生成/).waitFor()
    assert.equal(await page.locator('.renders').evaluate(e=>e.scrollWidth-e.clientWidth),0)
    for(const [index,state,text] of [[1,'pending',/暂未取得成片/],[2,'failed',/生成服务报告任务失败/],[3,'registered',/成片已登记/]]) {
      await button.click()
      await page.waitForFunction(n=>window.calls.length===n,index)
      assert(await button.isDisabled())
      assert(await page.locator('.renders header button').isDisabled())
      await page.evaluate(value=>window.reply(value),state)
      await page.getByText(text).waitFor()
    }
    assert.equal(await button.count(),0)
    await page.locator('.renders video').waitFor()
    const calls=await page.evaluate(()=>window.calls)
    assert.equal(calls.length,3)
    for(const call of calls)assert.deepEqual(call,['post','/drama/renders/reconcile',{projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef'}])
    await page.reload({waitUntil:'networkidle'})
    await button.click()
    await page.waitForFunction(()=>window.calls.length===1)
    await page.evaluate(()=>window.changeEpisode('EP002'))
    await page.getByText(/本集还没有已登记/).waitFor()
    await page.evaluate(()=>window.reply('registered'))
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
    assert.equal(await page.locator('.renders video,.renders .job-list button').count(),0)
    assert.equal(await page.getByText(/成片已登记/).count(),0)
    await page.getByText(/暂时无法确认工作流配置/).waitFor()
    assert.deepEqual(errors,[])
    console.log(width,'acknowledgement gating, status updates, registration, stale reply PASS')
    await page.close()
  }
} finally {
  await browser?.close()
  server.httpServer.closeAllConnections()
  await server.close()
}
