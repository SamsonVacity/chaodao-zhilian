import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'password-recovery-'))
const entry=`import {createApp,h} from 'vue'
import {createPinia} from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import {createRouter,createMemoryHistory,RouterView} from 'vue-router'
import Forgot from './views/ForgotPasswordView.vue'
import Reset from './views/ResetPasswordView.vue'
const router=createRouter({history:createMemoryHistory(),routes:[
  {path:'/',redirect:'/forgot-password'},
  {path:'/forgot-password',component:Forgot},
  {path:'/reset-password',component:Reset},
  {path:'/login',component:{render:()=>h('div',{id:'login-page'})}},
  {path:'/:pathMatch(.*)*',redirect:'/forgot-password'}]})
window.go=path=>router.push(path)
createApp({render:()=>h(RouterView)}).use(createPinia()).use(ElementPlus).use(router).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'recovery-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:1280,height:900}})
  page.setDefaultTimeout(5000)
  const errors=[];page.on('pageerror',e=>errors.push(e.message))
  const base=server.resolvedUrls.local[0]
  const origin=new URL(base).origin
  const posts=[]
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==origin)return r.abort()
    if(req.method()==='POST'&&u.pathname==='/api/v1/auth/password/forgot'){
      posts.push(['forgot',req.postDataJSON()])
      return r.fulfill({json:{code:200,data:{sent:true}}})
    }
    if(req.method()==='POST'&&u.pathname==='/api/v1/auth/password/reset'){
      const body=req.postDataJSON();posts.push(['reset',body])
      if(body.token==='badtoken')return r.fulfill({status:401,json:{message:'链接无效或已过期'}})
      return r.fulfill({json:{code:200,data:{message:'密码已重置，请用新密码登录'}}})
    }
    // SPA 路由（/forgot-password 等）必须由预览服务回退到 index.html。
    if(u.pathname.startsWith('/api/'))return r.abort()
    return r.continue()
  })
  await page.goto(base)

  // 1) 申请重置：邮箱必填，提交后显示不泄露账号是否存在的统一文案
  await page.evaluate(()=>window.go('/forgot-password'))
  await page.getByText('找回密码').waitFor()
  await page.getByRole('button',{name:'发送重置邮件'}).click()
  await page.getByText('请输入邮箱').waitFor()
  await page.getByPlaceholder('you@example.com').fill('User@Example.com')
  await page.getByRole('button',{name:'发送重置邮件'}).click()
  await page.getByText(/如果该邮箱已注册，重置邮件已经发出/).waitFor()
  assert.deepEqual(posts,[['forgot',{email:'User@Example.com'}]])

  // 2) 缺令牌：明确提示并给重新申请入口
  await page.evaluate(()=>window.go('/reset-password'))
  await page.getByText('重置链接不完整，请重新申请。').waitFor()
  assert.equal(posts.length,1)

  // 3) 有令牌：两次密码不一致要拦下
  const token='a'.repeat(64)
  await page.evaluate(path=>window.go(path),'/reset-password?token='+token)
  await page.getByPlaceholder('至少 6 位，含大写字母').waitFor()
  await page.getByPlaceholder('至少 6 位，含大写字母').fill('BrandNewPassw0rd')
  await page.getByPlaceholder('再次输入新密码').fill('DifferentPassw0rd')
  await page.getByRole('button',{name:'设置新密码'}).click()
  await page.getByText('两次输入的密码不一致').waitFor()
  assert.equal(posts.length,1)

  // 4) 一致后提交成功，并跳回登录页
  await page.getByPlaceholder('再次输入新密码').fill('BrandNewPassw0rd')
  await page.getByRole('button',{name:'设置新密码'}).click()
  await page.getByText(/密码已重置，请用新密码登录/).waitFor()
  await page.waitForFunction(()=>document.getElementById('login-page')!==null)
  assert.equal(posts.length,2)
  assert.deepEqual(posts[1][1],{token,newPassword:'BrandNewPassw0rd'})

  // 5) 过期/已用令牌：服务端拒绝，页面给出可行动的提示
  await page.evaluate(()=>window.go('/reset-password?token=badtoken'))
  await page.getByPlaceholder('至少 6 位，含大写字母').fill('BrandNewPassw0rd')
  await page.getByPlaceholder('再次输入新密码').fill('BrandNewPassw0rd')
  await page.getByRole('button',{name:'设置新密码'}).click()
  await page.getByText(/重置失败/).waitFor()
  assert.equal(posts.length,3)
  assert.deepEqual(errors,[])

  console.log('password recovery request, missing token, mismatch, success redirect and rejected token PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
