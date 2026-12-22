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
import {createRouter,createMemoryHistory} from 'vue-router'
const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/',component:{template:'<div/>'}},
  {path:'/login',component:{template:'<div/>'}},
  {path:'/profile',component:{template:'<div/>'}}]})
const app=createApp(Profile).use(createPinia()).use(ElementPlus).use(router)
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
    const closes=[]
    const emailSends=[],emailTokens=[]
    await page.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin!==new URL(base).origin)return r.abort()
      if(req.method()==='POST'&&u.pathname==='/api/v1/auth/email/send-verification'){
        emailSends.push(1)
        return r.fulfill({json:{code:200,data:{sent:true}}})
      }
      if(req.method()==='POST'&&u.pathname==='/api/v1/auth/email/verify'){
        emailTokens.push(req.postDataJSON()?.token)
        return r.fulfill({json:{code:200,data:{message:'邮箱已验证'}}})
      }
      if(u.pathname==='/api/v1/auth/email/status'){
        return r.fulfill({json:{code:200,data:{
          email:owner==='alice'?'alice@example.com':null,
          verified:emailTokens.length>0}}})
      }
      if(req.method()==='POST'&&u.pathname==='/api/v1/auth/account/close'){
        closes.push(req.postDataJSON()?.password)
        return r.fulfill({json:{code:200,data:{message:'账号已注销'}}})
      }
      if(req.method()!=='GET')return r.abort()
      if(u.pathname==='/api/v1/resources/me/pending-renders'&&!u.search){
        const baseRow={projectId:'fixture-project',createdAt:new Date().toISOString()}
        const items=owner==='alice'?[
          {...baseRow,ep:'EP01',operationId:'hold-a',taskId:null,phase:'submitting',canReconcile:false},
          {...baseRow,ep:'EP03',operationId:'hold-c',taskId:'task-c',phase:'unconfirmed',canReconcile:false},
          {...baseRow,ep:'EP02',operationId:'hold-b',taskId:'task-b',phase:'acknowledged',canReconcile:true}]:[]
        return r.fulfill({json:{code:200,data:{items,hasMore:false}}})
      }
      if(u.pathname==='/api/v1/resources/me/history'){
        const before=u.searchParams.get('before')
        const row={resource:'meme_generation',operationId:'alice-only',createdAt:new Date().toISOString()}
        const data=owner==='bob'?{items:[],nextBefore:null}:before==='9007199254740997'?
          {items:[{...row,id:'9007199254740996',state:'reserved',units:'5',delta:'5'}],nextBefore:null}:
          {items:[{...row,id:'9007199254740997',state:'settled',units:'3',delta:'-2'}],nextBefore:'9007199254740997'}
        return r.fulfill({json:{code:200,data}})
      }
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
    // 邮箱验证：读状态 → 发信 → 粘贴令牌完成验证
    await page.getByRole('button',{name:'发送验证信'}).waitFor()
    assert.equal(await page.getByText('未验证').count(),1)
    await page.getByRole('button',{name:'发送验证信'}).click()
    await page.getByText(/验证信已发送/).waitFor()
    await page.getByPlaceholder('粘贴验证信中的令牌').fill('b'.repeat(64))
    await page.getByRole('button',{name:'完成验证'}).click()
    await page.getByText('邮箱已验证。').waitFor()
    await page.locator('.el-tag',{hasText:'已验证'}).waitFor()
    assert.deepEqual(emailSends,[1])
    assert.deepEqual(emailTokens,['b'.repeat(64)])
    console.log(width,'email verification status, send and token confirm PASS')
    const tab=page.getByRole('tab',{name:'资源额度'})
    await tab.waitFor();assert.equal(calls,0)
    await tab.click()
    const panel=page.getByRole('region',{name:'我的资源额度'})
    await panel.getByText('12',{exact:true}).waitFor();assert.equal(calls,1)
    const pending=page.getByRole('region',{name:'待核对视频'})
    await pending.getByRole('button',{name:'查看待核对视频'}).click()
    await pending.getByText(/尚未取得任务编号/).waitFor()
    await pending.getByText(/任务编号：task-b/).waitFor()
    await pending.getByText(/task-c。渲染服务尚未确认受理/).waitFor()
    assert.equal(await pending.getByText(/对应分集核对结果/).count(),1)
    assert.equal(await pending.locator('li').count(),3)
    assert.equal(await pending.getByText(/hold-a/).count(),1)
    const history=page.getByRole('region',{name:'用量明细'})
    await history.getByText(/结算 3 次，返还 2 次/).waitFor()
    await history.getByText('加载更早记录').click()
    await history.getByText(/预留 5 次/).waitFor()
    assert.equal(await history.locator('li').count(),2)
    await page.getByRole('tab',{name:'基本信息'}).click()
    assert.equal(await page.locator('section[aria-label="我的资源额度"]').count(),0)
    await tab.click();await panel.getByText('12',{exact:true}).waitFor();assert.equal(calls,2)
    owner='bob';await page.evaluate(()=>window.selectAccount('bob'))
    await panel.getByText('尚未配置个人资源额度').waitFor();assert.equal(calls,3)
    await history.getByText('暂无用量记录').waitFor()
    await pending.getByRole('button',{name:'查看待核对视频'}).click()
    await pending.getByText('暂无待核对视频').waitFor()
    assert.equal(await pending.getByText(/fixture-project/).count(),0)
    console.log(width,'pending render details, missing task ID and account isolation PASS')
    assert.equal(await history.getByText(/alice-only/).count(),0)
    console.log(width,'history cursor, partial settlement and account cleanup PASS')
    assert.equal(await panel.locator('article').count(),0)
    assert.deepEqual(errors,[]);await page.close()
    console.log(width,'profile lazy balances, tab cleanup, reload and owner isolation PASS')
    // 注销账号：两次确认，取消不发请求，确认才带密码调用接口
    const closePage=await browser.newPage({serviceWorkers:'block',viewport:{width,height:850}})
    closePage.setDefaultTimeout(4000)
    const closeErrors=[];closePage.on('pageerror',e=>closeErrors.push(e.message))
    await closePage.route('**/*',r=>{
      const req=r.request(),u=new URL(req.url())
      if(u.origin!==new URL(base).origin)return r.abort()
      if(req.method()==='POST'&&u.pathname==='/api/v1/auth/account/close'){
        closes.push(req.postDataJSON()?.password)
        return r.fulfill({json:{code:200,data:{message:'账号已注销'}}})
      }
      if(req.method()!=='GET')return r.abort()
      if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
      return r.fulfill({json:{code:200,data:{id:'alice',username:'alice',role:'user'}}})
    })
    await closePage.goto(base,{waitUntil:'networkidle'})
    await closePage.getByRole('tab',{name:'修改密码'}).click()
    await closePage.getByPlaceholder('当前登录密码').fill('correct-horse')
    await closePage.getByRole('button',{name:'注销账号',exact:true}).click()
    await closePage.locator('.el-message-box').getByRole('button',{name:'取消'}).click()
    await closePage.waitForTimeout(120)
    assert.deepEqual(closes,[],'取消确认不能发注销请求')
    await closePage.getByRole('button',{name:'注销账号',exact:true}).click()
    await closePage.locator('.el-message-box').getByRole('button',{name:'确认注销'}).click()
    await closePage.getByText('账号已注销').waitFor()
    assert.deepEqual(closes,['correct-horse'])
    assert.deepEqual(closeErrors,[])
    await closePage.close()
    console.log(width,'account close cancel, password confirmation and receipt PASS')
  }
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
