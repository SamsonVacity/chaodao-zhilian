import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', {paths:[process.env.PW_HOME || process.cwd()]}))
const outDir = await mkdtemp(join(tmpdir(), 'meme-media-'))
const entry = `
import {createApp, h, ref} from 'vue'
import {createPinia} from 'pinia'
import Image from './components/PrivateMemeImage.vue'
const owner=ref('alice')
window.change=id=>owner.value=id
createApp({render:()=>h(Image,{owner:owner.value,url:'/api/v1/memes/assets/demo.gif',alt:'fixture',download:true})}).use(createPinia()).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'private-media-fixture',enforce:'pre',
  transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry},
}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge',headless:true})
  const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:true})
  page.setDefaultTimeout(6000)
  const base=server.resolvedUrls.local[0]
  const bytes=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  let calls=0
  await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url())
    if(req.method()!=='GET'||u.origin!==new URL(base).origin)return route.abort()
    if(u.pathname==='/api/v1/memes/assets/demo.gif'){
      calls++
      if(calls===3)return route.fulfill({contentType:'image/gif',body:'invalid-image'})
      return calls===2 ? route.fulfill({status:404,contentType:'application/json',body:'{}'}) : route.fulfill({contentType:'image/gif',body:bytes})
    }
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return route.continue()
    return route.abort()
  })
  await page.goto(base,{waitUntil:'networkidle'})
  await page.waitForFunction(()=>document.querySelector('img')?.naturalWidth===1)
  assert.match(await page.locator('img').getAttribute('src'),/^blob:/)
  const pending=page.waitForEvent('download')
  await page.getByText('下载图片').click()
  const file=await pending
  assert.equal(file.suggestedFilename(),'demo.gif')
  assert.deepEqual(await readFile(await file.path()),bytes)
  await page.evaluate(()=>window.change('bob'))
  await page.getByText('图片不可用').waitFor()
  assert.equal(await page.locator('#app img,#app a').count(),0)
  const retry=page.getByRole('button',{name:'重试加载'})
  await retry.click()
  await retry.waitFor()
  assert.equal(await page.locator('#app a').count(),0)
  await retry.click()
  await page.getByText('下载图片').waitFor()
  await page.evaluate(()=>window.change(null))
  await page.getByText('暂无图片').waitFor()
  assert.equal(calls,4)
  console.log('private GIF decode, download, account change and logout PASS')
} finally {
  await browser?.close();server.httpServer.closeAllConnections();await server.close()
}
