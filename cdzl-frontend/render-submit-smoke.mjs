// Browser-only submission regression. No network writes, account or renderer.
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const outDir = await mkdtemp(join(tmpdir(), 'cdzl-submit-'))
const entry = `
import {createApp, h, ref} from 'vue'
import {createPinia} from 'pinia'
import axios from 'axios'
const taskId='1234567812344abc8123456789abcdef'
const episode=ref('EP001')
window.switchEpisode=ep=>episode.value=ep
window.calls=[]
let state=''
axios.defaults.adapter=config=>new Promise((resolve,reject)=>{
  window.calls.push([config.method,config.url,JSON.parse(config.data)])
  window.reply=value=>{
    if(value==='timeout') return reject(new Error('offline'))
    if(value==='conflict') {
      state='acknowledged'
      return reject({config,response:{status:409,data:{message:'existing task'}}})
    }
    state=value==='failed'?'':value
    const status=config.url.endsWith('/reconcile')?200:202
    resolve({config,headers:{},status,statusText:'OK',data:{code:200,data:{taskId,state:value}}})
  }
})
async function start(){
  const Panel=(await import('./components/drama/EpisodeRenders.vue')).default
  const readCatalog=async(_,ep)=>({items:[],templateStatus:window.templateStatus??'compatible',unavailable:0,unreadableJobs:0,jobs:state && ep==='EP001'?[{taskId,state}]:[]})
  createApp({render:()=>h(Panel,{writable:true,projectId:'demo',episode:episode.value,readCatalog})}).use(createPinia()).mount('#app')
}
start()`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'offline-submit',enforce:'pre',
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
    const errors=[],writes=[]
    page.on('pageerror',e=>errors.push(e.name))
    await page.route('**/*',route=>{
      const req=route.request(),u=new URL(req.url())
      if(req.method()!=='GET') writes.push(req.method())
      if(req.method()==='GET' && u.origin===new URL(base).origin && (u.pathname==='/'||u.pathname.startsWith('/assets/')))return route.continue()
      return route.abort()
    })
    const generate=page.getByRole('button',{name:'生成本集视频'})
    const confirm=page.getByRole('button',{name:'确认提交一次'})
    await page.goto(base,{waitUntil:'networkidle'})
    await generate.click()
    await confirm.waitFor()
    await page.getByRole('button',{name:'刷新',exact:true}).click()
    await generate.waitFor()
    assert.equal(await confirm.count(),0)
    assert.equal(await page.evaluate(()=>window.calls.length),0)
    for (const [status, hint] of [['disabled','生成尚未配置'],['missing','尚未配置已批准'],['incompatible','输出节点不兼容'],['unavailable','无法确认工作流'],['unknown','无法确认工作流']]) {
      await page.evaluate(value=>{window.templateStatus=value},status)
      await page.getByRole('button',{name:'刷新',exact:true}).click()
      await page.getByText(hint).waitFor()
      assert.equal(await generate.count(),0)
      assert.equal(await page.evaluate(()=>window.calls.length),0)
    }
    console.log(width,'preflight disabled/missing/incompatible/unavailable/unknown PASS')
    for(const state of ['acknowledged','unconfirmed','timeout','switch','conflict']) {
      await page.goto(base,{waitUntil:'networkidle'})
      await generate.click()
      await confirm.waitFor()
      assert.equal(await page.evaluate(()=>window.calls.length),0)
      await confirm.evaluate(el=>{el.click();el.click()})
      await page.waitForFunction(()=>window.calls.length===1)
      assert(await page.getByText('正在提交…').isDisabled())
      assert(await page.getByText('刷新',{exact:true}).isDisabled())
      if(state==='switch') {
        await page.evaluate(()=>window.switchEpisode('EP002'))
        await generate.waitFor()
      }
      await page.evaluate(s=>window.reply(s==='switch'?'acknowledged':s),state)
      if(state==='switch') {
        await page.getByText(/本集成片 · EP002/).waitFor()
        assert.equal(await page.locator('.renders [role=status]').count(),0)
      } else {
        await page.getByText(/本集有未核清的任务/).waitFor()
        assert.equal(await generate.count(),0)
        assert.equal(await page.getByRole('button',{name:/核对生成结果/}).count(),['acknowledged','conflict'].includes(state)?1:0)
        if(state==='conflict')await page.getByText(/已拦截重复请求/).waitFor()
        if(state==='timeout')await page.getByText(/提交结果不确定/).waitFor()
      }
      assert.deepEqual(await page.evaluate(()=>window.calls),[['post','/drama/renders/submit',{projectId:'demo',ep:'EP001',confirm:true}]])
    }
    // A confirmed failure refreshes the list, but must never itself start another job.
    await page.reload({waitUntil:'networkidle'})
    await generate.click()
    await confirm.click()
    await page.waitForFunction(()=>window.calls.length===1)
    await page.evaluate(()=>window.reply('acknowledged'))
    await page.getByRole('button',{name:/核对生成结果/}).click()
    await page.waitForFunction(()=>window.calls.length===2)
    await page.evaluate(()=>window.reply('failed'))
    await page.getByText(/生成服务报告任务失败/).waitFor()
    await generate.waitFor()
    await generate.click()
    await confirm.waitFor()
    await page.getByRole('button',{name:'取消',exact:true}).click()
    assert.deepEqual(await page.evaluate(()=>window.calls),[
      ['post','/drama/renders/submit',{projectId:'demo',ep:'EP001',confirm:true}],
      ['post','/drama/renders/reconcile',{projectId:'demo',ep:'EP001',taskId:'1234567812344abc8123456789abcdef'}],
    ])
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[])
    console.log(width,'confirmation, double click, receipt, timeout, episode switch PASS')
    await page.close()
  }
} finally {
  await browser?.close();server.httpServer.closeAllConnections();await server.close()
}
