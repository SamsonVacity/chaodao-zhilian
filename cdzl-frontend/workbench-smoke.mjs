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
// 这三份是 main.ts 引的全局样式：drama-theme.css 就是短剧工坊的明暗主题层。
// 漏了它，页面背景是亮的而 naive-ui 按 theme 取暗色令牌 → 白字白底，按钮隐形。
import './assets/styles/main.scss'
import './assets/styles/drama-theme.css'
import './assets/styles/drama-code.css'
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
      // 技能版本 × 通过率：让「按指纹统计」在首屏就能被看见
      skill_stats:[{stage:'assets',skill_digest:'abc123def456',attempts:3,passed:2,pass_rate:0.667,last_at:'2026-12-22 10:00:00'}],
    }],
    [/\/drama\/stages$/, {stages:STAGES.map(id=>({id,name:NAMES[id],doc:NAMES[id]+'.md'}))}],
    [/\/drama\/skills$/, {root:'skills',skills:{}}],
    [/\/drama\/health$/, {ok:true}],
    [/\/drama\/trash$/, {trash:[]}],
    // QA 总览：loadQa 是无条件调用的，返回 {} 会让模板里的
    // `qaData.locked.summary` 直接把整页渲染打崩（摸排实测到过一次）
    [/\/drama\/projects\/[^/]+\/qa$/, {ep:'EP001',stage:'write',
      locked:{question:'',can_run:false,summary:'还没到能跑的一步',missing_deps:[],other_locked:[]},
      fed:{question:'',stage_name:'分集剧本',summary:'尚未生成',model:'',max_tokens:0,skill:'',
        skill_digest:'',skill_chars:0,extra_skills:[],refs:[],refs_dropped:[],refs_budget:0,
        refs_chars:0,upstream_docs:[],upstream_budget:0,upstream_chars:0,prompt_chars:0,memory_chars:0},
      impact:{question:'',stage_name:'分集剧本',summary:'暂无下游影响',downstream:[],
        downstream_passed_ids:[],downstream_passed_names:[],current_stale_ids:[],current_stale_names:[]},
      last_diff:{question:'',stage_name:'分集剧本',summary:'尚无版本对比',available:false,
        need_rerun_downstream:[],need_rerun_names:[]}}],
    // 路径是 /api/v1/drama/projects/<id>/doc/<stage>——`[^/]+` 只能吃一段，
    // 少写 projects/<id> 会永远匹配不上，文档桩形同虚设（之前就踩过）
    [/\/drama\/projects\/[^/]+\/doc\/develop$/, {stage:'develop',chars:88,
      text:'# 故事开发\n\n- 推荐导演风格：希区柯克\n- 推荐理由：原著以日常空间藏威胁、信息差贯穿全篇\n'}],
    [/\/drama\/projects\/[^/]+\/doc\/[^/]+$/, {stage:'write',text:'',chars:0}],
    // 按后缀匹配：真实路径带项目 id（/drama/projects/:id/pipeline），写死前缀匹配不到，
    // pipe.llm 变 undefined 会让模板里的 pipe?.llm.base_url 直接抛错
    [/\/pipeline$/, {episodes:{},plan:[],llm:{configured:true,model:'mock-model',base_url:'http://127.0.0.1:9'}}],
    [/\/drama\/[^/]+\/versions$/, []],
    [/\/drama\/[^/]+\/images/, {entries:[],items:[]}],
    [/\/drama\/memory/, {items:[]}],
    // llm_configured 必须在这一层给：组件先读 llmCfg，{} 是 truthy 会短路掉 pipeline 分支
    [/\/drama\/llm/, {llm_configured:true,image_configured:true,llm_model:'mock-model',llm_base_url:'http://127.0.0.1:9',llm_stages:{}}],
    [/\/models\//, {items:[],data:[]}],
    [/\/drama\/renders/, {items:[],jobs:[]}],
  ]
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    if(req.method()==='GET'){
      const hit=shapes.find(([re])=>re.test(u.pathname))
      if(u.pathname.includes('/doc/develop'))console.log('  DEVELOP DATA '+JSON.stringify(hit&&hit[1]).slice(0,200))
      return r.fulfill({json:{code:200,data:hit?hit[1]:{}}})
    }
    return r.fulfill({json:{code:200,data:{ok:true}}})
  })
  await page.goto(base,{waitUntil:'networkidle'})
  await page.evaluate(()=>window.go('demo'))
  await page.waitForTimeout(900)
  // 新版工作台默认落在「开工台」总览，阶段头/文档区/出图区都在「流水线」页签里。
  // getByRole 可能同时命中主导航与子导航（两个「流水线」），改用 nav 内按文本取第一个。
  const pipeTab = page.locator('nav button').filter({hasText:/^流水线$/}).first()
  if (await pipeTab.count()) { await pipeTab.click(); await page.waitForTimeout(600) }
  // 阶段头里的技能通过率徽章是 `v-if="viewMode === 'pro'"`——默认停在「引导」视图时
  // 它根本不渲染，断言必然超时（摸排时踩过：切了页签还不够，还要切视图）
  const proBtn = page.locator('button').filter({hasText:/^专业$/}).first()
  if (await proBtn.count()) { await proBtn.click(); await page.waitForTimeout(500) }
  await page.waitForTimeout(800)
  // 技能版本 × 通过率：数据来自 episodes[ep]["steps"] 的聚合，必须真的显示在阶段头
  await page.locator('.wb-rail .wb-stg',{hasText:'视觉设定'}).click()
  await page.waitForTimeout(300)
  const rate=await page.locator('.wb-shd-rate').innerText()
  assert.match(rate,/通过 2\/3/,'阶段头要显示技能通过率，实际='+rate)

  // 出图区只在 图片提示词 / 分镜 阶段出现：切过去截一张，核对操作效率与信息层级
  await page.getByRole('button',{name:/图片提示词/}).click()
  await page.waitForTimeout(500)
  const imgSec=page.locator('.wb-img')
  assert.ok(await imgSec.count()>0,'切到图片提示词阶段要出现出图区')
  if(process.env.CDZL_SCREENSHOT){
    await imgSec.screenshot({path:process.env.CDZL_SCREENSHOT.replace(/\.png$/,'-img.png')})
  }

  const text=await page.locator('body').innerText()
  // 原著分析推荐：develop 文档里的 `- 推荐导演风格：X` 必须被读出来并显示
  const rec=await page.locator('.wb-kv-rec').count()
  assert.ok(rec>0,'项目速览要显示「原著分析推荐」，实际 count='+rec)
  const recText=await page.locator('.wb-kv-rec').innerText()
  assert.match(recText,/希区柯克/,'推荐值要来自 develop 文档，实际='+recText)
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
  const diag=await page.evaluate(()=>{
    const act=document.querySelector('.wb-orch-act')
    const btns=[...(act?.querySelectorAll('button')||[])].map(b=>{
      const cs=getComputedStyle(b),r=b.getBoundingClientRect()
      return {t:(b.innerText||'').trim().slice(0,10),color:cs.color,bg:cs.backgroundColor,
        bd:cs.borderColor,vis:cs.visibility,op:cs.opacity,w:Math.round(r.width),h:Math.round(r.height),
        disabled:b.disabled}
    })
    return {href:location.href,hasGo:typeof window.go,btns,
      opt:document.querySelector('.wb-orch-opt')?.innerText||'(missing)'}
  })
  console.log('--- diag ---'); console.log(JSON.stringify(diag,null,1))
  console.log('--- body chars='+text.length+' ---')
  console.log(text.slice(0,600))
  assert.deepEqual(errors,[],'挂载过程不能抛错：'+errors.join(' | '))
  assert.ok(text.length>50,'页面有内容')
  // 调试用：CDZL_SCREENSHOT=<路径> 时把首屏存下来，改版前后对比看
  if(process.env.CDZL_SCREENSHOT){
    await page.screenshot({path:process.env.CDZL_SCREENSHOT,fullPage:false})
    // 局部图：整页缩放后小按钮看不清，编排条单独截一张用来核对对比度
    const orch=page.locator('.wb-orch')
    if(await orch.count()) await orch.screenshot({path:process.env.CDZL_SCREENSHOT.replace(/\.png$/,'-orch.png')})
    console.log('screenshot -> '+process.env.CDZL_SCREENSHOT)
  }
  console.log('workbench mounts without pageerror; body chars='+text.length)
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
