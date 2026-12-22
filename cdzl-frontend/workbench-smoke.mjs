// DramaWorkbenchView 的最小挂载安全网。
//
// 为什么需要：重做前这个3812 行的组件**没有任何浏览器回归**——改坏了只有
// build 能发现模板错误，运行时崩溃（ref 未定义、接口形状不对、挂载即抛）
// 完全没人管。这个 smoke 只做一件事：把它真的挂起来，断言核心骨架在、
// 没有 pageerror。它不覆盖业务逻辑（那是各接口自己的测试），覆盖的是
// 「重做之后页面还活着」。
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'workbench-'))
const entry=`import {createApp,h} from 'vue'
import {createPinia} from 'pinia'
import {createRouter,createMemoryHistory,RouterView} from 'vue-router'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import Workbench from './views/drama/DramaWorkbenchView.vue'
const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/drama/:id',component:Workbench,name:'DramaWorkbench'},
  {path:'/:pathMatch(.*)*',redirect:'/drama/demo'}]})
window.go=id=>router.push('/drama/'+id)
createApp({render:()=>h(RouterView)}).use(createPinia()).use(router).use(ElementPlus).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'workbench-fixture',enforce:'pre',transform(_,id){
  if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry
}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1600,height:950}})
  page.setDefaultTimeout(6000)
  const errors=[]
  page.on('pageerror',e=>errors.push(e.message))
  // Vue 的渲染/挂载错误默认只走 console.error，不会变成 pageerror——不抓就全是盲区
  page.on('console',m=>{if(m.type()==='error')console.log('CONSOLE:',m.text().slice(0,300))})
  const base=server.resolvedUrls.local[0]
  const origin=new URL(base).origin
  const STAGES=['analyze','breakdown','develop','write','assets','image-prompts','director','storyboard','video-prompts','review']
  const NAMES={'analyze':'原著分析','breakdown':'对标拆解','develop':'故事开发','write':'分集剧本','assets':'视觉设定','image-prompts':'图片提示词','director':'导演定调','storyboard':'分镜与首帧','video-prompts':'视频提示词','review':'成片审查'}
  // 依赖关系下的真实状态：前四步过、视觉设定草稿、其余锁死
  const STATUS={analyze:'passed',breakdown:'passed',develop:'passed',write:'passed',
    assets:'draft','image-prompts':'locked',director:'locked',storyboard:'locked',
    'video-prompts':'locked',review:'locked'}
  // 与 sidecar stages.py 的依赖一致：空状态的「等待上游」就靠它渲染
  const DEPS={analyze:[],breakdown:[],develop:['analyze','breakdown'],write:[],assets:[],
    'image-prompts':['assets'],director:['write','assets'],
    storyboard:['director','write','assets'],'video-prompts':['storyboard','image-prompts'],
    review:['video-prompts']}
  const shapes=[
    [/\/drama\/projects$/, {projects:[]}],
    [/\/drama\/projects\/[^/]+$/, {
      id:'demo', title:'演示项目', episodes:['EP001','EP002','EP003'],
      brief:{aspect_ratio:'9:16',target_seconds:90,episode_count:3,director_style:'悬疑'},
      stages:STAGES.map(id=>({id,name:NAMES[id],status:STATUS[id],doc:NAMES[id]+'.md',
        deps:DEPS[id],can_run:STATUS[id]!=='locked',
        chars:STATUS[id]==='passed'?1200:0,
        gate:STATUS[id]==='passed'?{ok:true,reasons:[],blocked_by:[],warnings:[],issues:[],missing:[]}
          :{ok:false,reasons:['上游阶段尚未通过'],blocked_by:[],warnings:[],issues:[],missing:[]}})),
    }],
    [/\/drama\/stages$/, {stages:STAGES.map(id=>({id,name:NAMES[id],doc:NAMES[id]+'.md'}))}],
    [/\/drama\/skills$/, {root:'skills',skills:{}}],
    [/\/drama\/health$/, {ok:true}],
    [/\/drama\/trash$/, {trash:[]}],
    [/\/drama\/[^/]+\/doc\/[^/]+$/, {stage:'write',text:'# 演示\n\n第一集：主角登场。',chars:12}],
    [/\/drama\/pipeline$/, {episodes:{},plan:[],llm:{}}],
    [/\/drama\/[^/]+\/versions$/, []],
    [/\/drama\/[^/]+\/images/, {entries:[],items:[]}],
    [/\/drama\/memory/, {items:[]}],
    [/\/drama\/llm/, {}],
    [/\/models\//, {items:[],data:[]}],
    [/\/drama\/renders/, {items:[],jobs:[]}],
  ]
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    if(req.method()==='GET'){
      const hit=shapes.find(([re])=>re.test(u.pathname))
      return r.fulfill({json:{code:200,data:hit?hit[1]:{}}})
    }
    return r.fulfill({json:{code:200,data:{ok:true}}})
  })
  await page.goto(base,{waitUntil:'networkidle'})
  await page.evaluate(()=>window.go('demo'))
  await page.waitForTimeout(900)
  await page.waitForTimeout(800)
  const text=await page.locator('body').innerText()
  // 行为断言：切到被锁的「分镜与首帧」，空状态必须列出等待中的上游阶段并可点。
  // 只断言「页面有内容」挡不住「依赖芯片渲染不出来」这类回归。
  await page.getByRole('button',{name:/分镜与首帧/}).click()
  await page.waitForTimeout(300)
  const depNames=await page.locator('.wb-blank-dep').allInnerTexts()
  assert.ok(depNames.length>0,'锁定阶段要列出等待的上游，实际='+JSON.stringify(depNames))
  await page.locator('.wb-blank-dep').first().click()
  await page.waitForTimeout(300)
  const depGoto=await page.locator('.wb-blank').innerText()
  assert.ok(/视觉设定|导演定调|分集剧本/.test(depGoto),'点依赖芯片要跳到那一步，实际='+depGoto.slice(0,80))
  const diag=await page.evaluate(()=>({href:location.href,hasGo:typeof window.go,html:document.body.innerHTML.slice(0,300)}))
  console.log('--- diag ---'); console.log(JSON.stringify(diag,null,1))
  console.log('--- body chars='+text.length+' ---')
  console.log(text.slice(0,600))
  assert.deepEqual(errors,[],'挂载过程不能抛错：'+errors.join(' | '))
  assert.ok(text.length>50,'页面有内容')
  // 调试用：CDZL_SCREENSHOT=<路径> 时把首屏存下来，改版前后对比看
  if(process.env.CDZL_SCREENSHOT){
    await page.screenshot({path:process.env.CDZL_SCREENSHOT,fullPage:false})
    console.log('screenshot -> '+process.env.CDZL_SCREENSHOT)
  }
  console.log('workbench mounts without pageerror; body chars='+text.length)
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
