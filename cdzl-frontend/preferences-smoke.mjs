import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'preferences-'))
const entry=`import {createApp,h,watch} from 'vue';import {createPinia} from 'pinia';
import {useThemeStore} from './stores/theme';import {useAuthStore} from './stores/auth';
const Root={setup(){const t=useThemeStore(),a=useAuthStore();
window.api={set:t.setMode,sync:t.syncFromServer,mode:()=>t.mode,token:()=>a.token,login:()=>{a.token='fresh'}};
watch(()=>a.token,v=>{if(v)void t.syncFromServer()},{immediate:true});
return()=>h('div')},};
createApp({render:()=>h(Root)}).use(createPinia()).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'preferences-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:900}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0]
  const origin=new URL(base).origin
  const state={prefs:{theme:'light'},puts:[],failGet:false}
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(u.pathname==='/api/v1/preferences'&&req.method()==='GET'){
      if(state.failGet)return r.fulfill({status:500,json:{message:'boom'}})
      return r.fulfill({json:{code:200,data:{preferences:state.prefs}}})
    }
    if(u.pathname==='/api/v1/preferences'&&req.method()==='PUT'){
      const body=req.postDataJSON();state.puts.push(body);state.prefs[body.key]=body.value
      return r.fulfill({json:{code:200,data:body}})
    }
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    return r.abort()
  })
  // 已登录的 u1：本地是 dark，服务端是 light → 应当采用服务端值
  await page.addInitScript(()=>{
    localStorage.setItem('token','fixture-token')
    localStorage.setItem('user',JSON.stringify({id:'u1'}))
    localStorage.setItem('theme','dark')
  })
  await page.goto(base)
  await page.waitForFunction(()=>window.api&&window.api.mode()==='light')
  assert.equal(await page.evaluate(()=>document.documentElement.dataset.theme),'light')
  assert.deepEqual(state.puts,[],'同步阶段只读，不写')

  // 用户主动切换 → 写服务端
  await page.evaluate(()=>window.api.set('dark'))
  await page.waitForFunction(()=>window.api.mode()==='dark')
  await page.waitForTimeout(50)
  assert.deepEqual(state.puts,[{key:'theme',value:'dark'}])

  // 换账号 u2：服务端还没有这项偏好 → 把本地值推上去完成迁移
  state.prefs={}
  state.puts=[]
  await page.evaluate(()=>{localStorage.setItem('user',JSON.stringify({id:'u2'}))})
  await page.evaluate(()=>window.api.sync())
  await page.waitForTimeout(80)
  assert.deepEqual(state.puts,[{key:'theme',value:'dark'}])

  // 服务端读失败：保持本地值，且下次仍会重试
  state.prefs={}
  state.failGet=true
  await page.evaluate(()=>{localStorage.setItem('user',JSON.stringify({id:'u3'}))})
  await page.evaluate(()=>window.api.sync())
  await page.waitForTimeout(80)
  assert.equal(await page.evaluate(()=>window.api.mode()),'dark')
  state.failGet=false
  state.puts=[]
  await page.evaluate(()=>window.api.sync())
  await page.waitForTimeout(80)
  assert.deepEqual(state.puts,[{key:'theme',value:'dark'}],'读失败后允许重试并完成迁移')

  // 未登录时不请求服务端
  state.puts=[]
  await page.evaluate(async()=>{localStorage.removeItem('token');localStorage.removeItem('user')})
  await page.evaluate(()=>window.api.set('light'))
  await page.waitForTimeout(80)
  assert.deepEqual(state.puts,[],'未登录只写本地')

  console.log('preference server sync, migration, failure retry, account switch and guest local-only PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
