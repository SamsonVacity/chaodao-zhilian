// Actual profile page, local-only browser with a synthetic Pinia principal and stubbed HTTP.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'cdzl-profile-resource-'))
const entry=`import {createApp} from 'vue'
import {createPinia} from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import {useAuthStore} from './stores/auth'
import Profile from './views/ProfileView.vue'
const app=createApp(Profile).use(createPinia()).use(ElementPlus)
const auth=useAuthStore()
window.selectAccount=id=>{auth.user={id,username:id,role:'user'}}
window.selectAccount('alice')
app.mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'profile-resource-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const base=server.resolvedUrls.local[0]
  for(const width of [390,1440]){
    const page=await browser.newPage({serviceWorkers:'block',viewport:{width,height:850}})
    page.setDefaultTimeout(4000)
    const errors=[];page.on('pageerror',e=>errors.push(e.message))
    let calls=0,owner='alice'
    await page.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin!==new URL(base).origin||req.method()!=='GET')return r.abort()
      if(u.pathname==='/api/v1/resources/me/balances'&&!u.search){
        calls++
        const data=owner==='alice'?[{resource:'meme_generation',capacity:'20',reserved:'2',settled:'6',remaining:'12'}]:[]
        return r.fulfill({json:{code:200,data}})
      }
      if(u.pathname.startsWith('/api/v1/'))return r.fulfill({json:{code:200,data:{id:owner,username:owner,role:'user',enabled:false}}})
      if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
      return r.abort()
    })
    await page.goto(base,{waitUntil:'networkidle'})
    const tab=page.getByRole('tab',{name:'资源额度'})
    await tab.waitFor();assert.equal(calls,0)
    await tab.click()
    const panel=page.getByRole('region',{name:'我的资源额度'})
    await panel.getByText('12',{exact:true}).waitFor();assert.equal(calls,1)
    await page.getByRole('tab',{name:'基本信息'}).click()
    assert.equal(await page.locator('section[aria-label="我的资源额度"]').count(),0)
    await tab.click();await panel.getByText('12',{exact:true}).waitFor();assert.equal(calls,2)
    owner='bob';await page.evaluate(()=>window.selectAccount('bob'))
    await panel.getByText('尚未配置个人资源额度').waitFor();assert.equal(calls,3)
    assert.equal(await panel.locator('article').count(),0)
    assert.deepEqual(errors,[]);await page.close()
    console.log(width,'profile lazy balances, tab cleanup, reload and owner isolation PASS')
  }
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
