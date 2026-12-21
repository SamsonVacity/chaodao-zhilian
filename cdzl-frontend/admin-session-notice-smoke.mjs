// Render the production notice fragments in isolation; no admin API or login data.
import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { readFile, mkdtemp } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { parse } from 'vue/compiler-sfc'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const {chromium} = require(require.resolve('playwright-core',{paths:[process.env.PW_HOME || process.cwd()]}))
const source = await readFile('src/views/admin/AdminUserDetail.vue','utf8')
const template = parse(source).descriptor.template.content
const status = template.match(/<p v-if="!userLoading && user.id && !user.isActive"[^>]*>[\s\S]*?<\/p>/)?.[0]
const warning = template.match(/<el-alert v-if="editForm.role !== user.role"[\s\S]*?\/>/)?.[0]
assert.ok(status && warning)
const fixture = `<template><main>${status}${warning}</main></template>
<script setup>
import {reactive,ref} from 'vue'
const user=reactive({id:'fixture',isActive:true,role:'user'})
const editForm=reactive({role:'user'})
const userLoading=ref(false)
window.change=(enabled,role,loading)=>{user.isActive=enabled;editForm.role=role;userLoading.value=loading}
</script>`
const outDir = await mkdtemp(join(tmpdir(),'session-notice-'))
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'admin-notice-fixture',enforce:'pre',transform(_,id){
  id=id.replaceAll('\\','/')
  if(id.endsWith('/src/main.ts'))return `import {createApp} from 'vue';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import Notice from './views/admin/AdminUserDetail.vue';createApp(Notice).use(ElementPlus).mount('#app')`
  if(id.endsWith('/src/views/admin/AdminUserDetail.vue'))return fixture
}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const base=server.resolvedUrls.local[0]
  const page=await browser.newPage({serviceWorkers:'block'})
  page.setDefaultTimeout(4000)
  await page.route('**/*',r=>{const u=new URL(r.request().url());return r.request().method()==='GET'&&u.origin===new URL(base).origin&&(u.pathname==='/'||u.pathname.startsWith('/assets/'))?r.continue():r.abort()})
  await page.goto(base,{waitUntil:'networkidle'})
  for(const width of [390,1440]){
    await page.setViewportSize({width,height:800})
    const change=(...values)=>page.evaluate(args=>window.change(...args),values)
    await change(true,'user',false)
    assert.equal(await page.locator('main').innerText(),'')
    await change(false,'user',true)
    assert.equal(await page.locator('.session-note').count(),0)
    await change(false,'user',false)
    await page.getByText(/已撤销的设备会话不会恢复/).waitFor()
    await change(true,'maintainer',false)
    assert.equal(await page.locator('.session-note').count(),0)
    await page.getByText(/默认每 30 秒复查一次/).waitFor()
    await change(true,'user',false)
    assert.equal(await page.locator('.el-alert').count(),0)
    console.log(width,'suspension, loading, restoration and role warning PASS')
  }
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
