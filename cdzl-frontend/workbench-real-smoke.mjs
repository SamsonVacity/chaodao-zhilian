// 真数据版工作台截图：drama 接口转发到本地 sidecar，其余仍走桩。
//
// 为什么单独一个文件：workbench-smoke.mjs 是纯桩的 CI 冒烟（不需要服务，可重复）；
// 这个需要 sidecar 跑在 127.0.0.1:18999 且已建好项目——用于**核对真实数据下的
// 界面**（信息层级、空状态、门禁问题单、下一步指引），不进常规 CI。
//
// 用法：
//   1) DRAMA_SERVICE_KEY=... DRAMA_DATA_ROOT=... python cdzl-drama/sidecar/run.py
//   2) 用同一 DRAMA_DATA_ROOT + 同一 owner 建项目（见摸排记录）
//   3) node workbench-real-smoke.mjs <projectId>
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))

const SIDECAR=(process.env.DRAMA_SIDECAR||'http://127.0.0.1:18999').replace(/\/$/,'')
const KEY=process.env.DRAMA_SERVICE_KEY||'audit-local-key-0123456789abcdef0123456789'
const OWNER=Buffer.from('audit').toString('base64url')
const PROJECT=process.argv[2]
assert.ok(PROJECT,'用法: node workbench-real-smoke.mjs <projectId>')

const outDir=await mkdtemp(join(tmpdir(),'wb-real-'))
const entry=`import {createApp,h} from 'vue'
import {createPinia} from 'pinia'
import {createRouter,createMemoryHistory,RouterView} from 'vue-router'
import ElementPlus from 'element-plus'
import './assets/styles/main.scss'
import './assets/styles/drama-theme.css'
import './assets/styles/drama-code.css'
import Workbench from './views/drama/DramaWorkbenchView.vue'
const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/drama/:id',component:Workbench,name:'DramaWorkbench'},
  {path:'/:pathMatch(.*)*',redirect:'/drama/'+(window.__PID__||'x')}]})
window.go=id=>router.push('/drama/'+id)
createApp({render:()=>h(RouterView)}).use(createPinia()).use(router).use(ElementPlus).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'real-fixture',enforce:'pre',transform(_,id){
  if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry
}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false}})
let browser
try{
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1600,height:950}})
  page.setDefaultTimeout(8000)
  const errors=[]; page.on('pageerror',e=>errors.push(e.message))
  const base=server.resolvedUrls.local[0]; const origin=new URL(base).origin
  await page.addInitScript(p=>{window.__PID__=p},PROJECT)

  await page.route('**/*',async r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    // drama 链路：前端 /api/v1/drama/* → sidecar /api/*
    if(u.pathname.startsWith('/api/v1/drama/')){
      const target=SIDECAR+'/api/'+u.pathname.slice('/api/v1/drama/'.length)+u.search
      try{
        const resp=await fetch(target,{method:req.method(),headers:{
          'X-CDZL-Service-Key':KEY,'X-CDZL-Owner':OWNER,
          'content-type':'application/json'},body:req.method()==='GET'?undefined:req.postDataBuffer()})
        const body=await resp.text()
        return r.fulfill({status:resp.status,body,contentType:'application/json'})
      }catch(e){ return r.fulfill({status:502,body:JSON.stringify({message:String(e)}),contentType:'application/json'}) }
    }
    // 其余（登录、模型授权、用量…）走桩，让页面不因缺后端而崩
    if(req.method()==='GET')return r.fulfill({json:{code:200,data:{}}})
    return r.fulfill({json:{code:200,data:{ok:true}}})
  })

  await page.goto(base,{waitUntil:'networkidle'})
  await page.evaluate(id=>window.go(id),PROJECT)
  await page.waitForTimeout(1500)

  const text=await page.locator('body').innerText()
  const shot=process.env.CDZL_SCREENSHOT||'workbench-real.png'
  await page.screenshot({path:shot,fullPage:false})
  assert.deepEqual(errors,[],'不能有 pageerror：'+errors.join(' | '))
  assert.ok(text.length>120,'页面要有内容，实际 '+text.length+'\n正文：'+text.slice(0,400))
  console.log('PASS  body chars='+text.length+'  screenshot='+shot)
  console.log('--- 首屏前600字 ---'); console.log(text.slice(0,600))
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
