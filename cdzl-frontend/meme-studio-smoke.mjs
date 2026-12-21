import { createRequire } from 'node:module'
import assert from 'node:assert/strict'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const outDir = await mkdtemp(join(tmpdir(), 'studio-owner-'))
const entry = `
import {createApp} from 'vue'
import {createPinia} from 'pinia'
import ElementPlus from 'element-plus'
import 'element-plus/dist/index.css'
import {createRouter,createMemoryHistory} from 'vue-router'
import Studio from './views/meme/MemeStudioView.vue'
const router=createRouter({history:createMemoryHistory(),routes:[{path:'/',component:Studio}]})
createApp(Studio).use(createPinia()).use(router).use(ElementPlus).mount('#app')`
const fixture = `
const item={id:'job',templateKey:'demo',resultUrl:'/api/v1/memes/assets/out.gif',status:'succeeded',createdAt:new Date().toISOString()}
export const listMemeTemplates=async()=>[
  {key:'demo',name:'示例',tags:[],type:'gif',minImages:1,maxImages:1,textSlots:0,defaultTexts:[],previewUrl:'/public.gif'},
  {key:'text',name:'双行文字',tags:[],type:'static',minImages:0,maxImages:0,minTexts:2,textSlots:2,defaultTexts:[],previewUrl:'/public.gif'},
]
let calls=0
export const listMemeGenerations=async()=>{calls++;if(calls===1)return new Promise(r=>window.late=()=>r([]));if(calls===2)throw Error('offline');return window.identity.user.id==='alice'?[item]:[]}
export const uploadMemeAsset=async()=>window.delayUpload
  ?new Promise((_,reject)=>window.rejectUpload=()=>reject(new Error('old-upload-error')))
  :({id:'source',url:'/api/v1/memes/assets/source.gif'})
export const createMemeGeneration=async data=>{window.submitted=data;return window.queueOld?{id:'old',status:'queued'}:item}
export const getMemeGeneration=async()=>new Promise(resolve=>window.finishOld=()=>resolve({...item,id:'old',resultUrl:'/api/v1/memes/assets/old.gif'}))
export const makeMemeCaption=async()=>[]`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'studio-test',enforce:'pre',transform(code,id){
  id=id.replaceAll('\\','/')
  if(id.endsWith('/src/main.ts'))return entry
  if(id.endsWith('/src/api/meme.ts'))return fixture
  if(id.endsWith('/src/views/meme/MemeStudioView.vue'))return code.replace('const auth = useAuthStore()',`const auth = (window.identity = ref({user:{id:'alice'},isLoggedIn:true}).value)`)
}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge',headless:true})
  const base=server.resolvedUrls.local[0]
  const gif=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64')
  const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:true})
  page.setDefaultTimeout(6000)
  const errors=[]
  let usage={used:52,limit:60,remaining:8}
  page.on('pageerror',e=>errors.push(e.name))
  let cloudLoop=null
  let writes=0
  let holdRead=false, releaseRead
  let storage={assets:{files:2,bytes:512,unknown:1},outputs:{files:1,bytes:1024,unknown:0},knownBytes:1536}
  let grant='write'
  await page.route('**/*',route=>{
    const req=route.request(),u=new URL(req.url())
    if(u.origin===new URL(base).origin && u.pathname==='/api/v1/memes/preferences/loop'){
      if(req.method()==='PUT'){
        writes++
        if(writes===1)return route.fulfill({status:503,json:{code:503,message:'offline'}})
        cloudLoop=req.postDataJSON().loopGif
      }
      if(holdRead && req.method()==='GET'){
        releaseRead=()=>route.fulfill({json:{code:200,data:{loopGif:true}}})
        return
      }
      return route.fulfill({json:{code:200,data:{loopGif:cloudLoop}}})
    }
    if(req.method()!=='GET'||u.origin!==new URL(base).origin)return route.abort()
    if(u.pathname==='/api/v1/permissions/me/workshops')return route.fulfill({json:{code:200,data:[{
      app:'meme',configured:true,level:grant,canRead:!!grant,canWrite:grant==='write'
    }]}})
    if(u.pathname==='/api/v1/memes/usage/storage')return route.fulfill({json:{code:200,data:storage}})
    if(u.pathname==='/api/v1/memes/usage/daily')return route.fulfill({json:{code:200,data:usage}})
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return route.continue()
    if(u.pathname==='/public.gif'||u.pathname.startsWith('/api/v1/memes/assets/'))return route.fulfill({contentType:'image/gif',body:gif})
    return route.abort()
  })
  await page.goto(base,{waitUntil:'networkidle'})
  await page.waitForFunction(()=>!!window.late)
  assert.equal(await page.locator('.caption-row').count(),0)
  await page.locator('.meme-template-card').filter({hasText:'双行文字'}).click()
  await page.getByText('此模板无需上传图片').waitFor()
  assert.equal(await page.locator('#meme-asset-input').count(),0)
  const captions=page.locator('.caption-row input')
  await captions.first().fill('第一行')
  assert(await page.locator('.generate-btn').isDisabled())
  await captions.last().fill('第二行')
  await page.getByRole('button',{name:'可创作'}).waitFor()
  grant='read'
  await page.getByRole('button',{name:'可创作'}).click()
  await page.getByRole('button',{name:'仅可查看'}).waitFor()
  assert(await page.locator('.generate-btn').isDisabled())
  assert(await page.locator('.ai-caption-btn').isDisabled())
  grant='write'
  await page.getByRole('button',{name:'仅可查看'}).click()
  await page.getByRole('button',{name:'可创作'}).waitFor()
  console.log('workshop write downgrade and restoration PASS')
  assert(await page.locator('.generate-btn').isEnabled())
  await page.locator('.meme-template-card').filter({hasText:'示例'}).click()
  assert.equal(await captions.count(),0)
  console.log('zero image/text slots and two required captions PASS')
  const loop=page.getByRole('switch')
  assert.equal(await loop.isChecked(),true)
  await page.locator('.option-row .el-switch').click()
  assert.equal(await loop.isChecked(),false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice')),'0')
  await page.getByText('重试同步',{exact:true}).waitFor()
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice:pending')),'0')
  cloudLoop=true
  await page.reload({waitUntil:'networkidle'})
  await page.getByText(/本机有未同步的修改/).waitFor()
  assert.equal(await loop.isChecked(),false)
  assert.equal(writes,1)
  await page.getByText('重试同步',{exact:true}).click()
  await page.locator('.loop-sync').getByText('已同步',{exact:true}).or(page.getByText('已同步',{exact:true})).first().waitFor()
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice:pending')),null)
  assert.equal(cloudLoop,false)
  assert.equal(writes,2)
  cloudLoop=true
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await page.waitForFunction(()=>document.querySelector('[role=switch]')?.getAttribute('aria-checked')==='true')
  assert.equal(writes,2)
  holdRead=true
  const sent=page.waitForRequest(req=>new URL(req.url()).pathname==='/api/v1/memes/preferences/loop')
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await sent
  await page.evaluate(()=>{
    const key='cdzl:meme:loop:alice'
    localStorage.setItem(key,'0')
    window.dispatchEvent(new StorageEvent('storage',{key,newValue:'0',storageArea:localStorage}))
  })
  await page.getByText(/等待核对云端偏好/).waitFor()
  assert.equal(await loop.isChecked(),false)
  holdRead=false
  const done=page.waitForResponse(res=>new URL(res.url()).pathname==='/api/v1/memes/preferences/loop')
  await releaseRead()
  await (await done).finished()
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.equal(await loop.isChecked(),false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice')),'0')
  assert.equal(writes,2)
  console.log('stale cloud read after local tab update PASS')
  await page.evaluate(()=>localStorage.setItem('cdzl:meme:loop:alice:pending','0'))
  await page.reload({waitUntil:'networkidle'})
  cloudLoop=null
  const adopt=page.getByRole('button',{name:'改用云端设置'})
  await adopt.click()
  await page.getByText(/云端尚无设置/).waitFor()
  assert.equal(await loop.isChecked(),false)
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice:pending')),'0')
  cloudLoop=true
  await adopt.click()
  await adopt.waitFor({state:'detached'})
  assert.equal(await loop.isChecked(),true)
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:alice:pending')),null)
  assert.equal(writes,2)
  console.log('explicit cloud recovery without a write PASS')
  cloudLoop=null
  await page.getByText('今日 52 / 60 · 剩余 8').waitFor()
  await page.getByRole('button',{name:'生成历史'}).click()
  await page.getByText('素材 2 个 · 成品 1 个').waitFor()
  await page.getByText(/其中 1 个文件大小未知/).waitFor()
  storage={...storage,knownBytes:-1}
  await page.getByRole('button',{name:'刷新用量'}).click()
  await page.getByText(/存储用量暂不可用/).waitFor()
  storage={assets:{files:3,bytes:1024,unknown:0},outputs:{files:2,bytes:1024,unknown:0},knownBytes:2048}
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.getByText('素材 3 个 · 成品 2 个').waitFor()
  assert.equal(await page.getByText(/文件大小未知/).count(),0)
  await page.getByText('重新加载',{exact:true}).click()
  await page.locator('.history-item a').waitFor()
  await page.evaluate(()=>window.late())
  assert.equal(await page.locator('.history-item').count(),1)
  await page.keyboard.press('Escape')
  await page.locator('.history-item').waitFor({state:'detached'})
  await page.locator('#meme-asset-input').setInputFiles({name:'fixture.gif',mimeType:'image/gif',buffer:gif})
  await page.locator('.asset-thumb img').waitFor()
  usage={used:60,limit:60,remaining:0}
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  await page.getByText('今日 60 / 60 · 剩余 0').waitFor()
  assert(await page.locator('.generate-btn').isDisabled())
  usage={used:0,limit:60,remaining:60}
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')))
  await page.getByText('今日 0 / 60 · 剩余 60').waitFor()
  await page.evaluate(()=>window.queueOld=true)
  await page.locator('.generate-btn').click()
  await page.waitForFunction(()=>!!window.finishOld)
  await page.evaluate(()=>window.queueOld=false)
  await page.locator('.generate-btn').click()
  await page.locator('.result-preview a').waitFor()
  await page.evaluate(()=>window.finishOld())
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.equal(await page.locator('.result-preview a').getAttribute('download'),'out.gif')
  assert.deepEqual(await page.evaluate(()=>window.submitted.assetIds),['source'])
  const saved=page.waitForEvent('download')
  await page.locator('.result-preview a').click()
  assert.deepEqual(await readFile(await (await saved).path()),gif)
  grant=null
  await page.getByRole('button',{name:'可创作'}).click()
  await page.getByRole('button',{name:'尚未授权'}).waitFor()
  assert.equal(await page.locator('.asset-thumb,.result-preview').count(),0)
  assert.equal(await page.locator('.meme-shell,.generate-btn').count(),0)
  assert(await page.getByRole('button',{name:'生成历史'}).isDisabled())
  await page.getByText('请联系管理员申请表情工坊访问权限。').waitFor()
  grant='write'
  await page.getByRole('button',{name:'尚未授权'}).click()
  await page.getByRole('button',{name:'可创作'}).waitFor()
  await page.locator('#meme-asset-input').setInputFiles({name:'fixture.gif',mimeType:'image/gif',buffer:gif})
  await page.locator('.asset-thumb img').waitFor()
  await page.locator('.asset-thumb button').click()
  await page.evaluate(()=>window.delayUpload=true)
  await page.locator('#meme-asset-input').setInputFiles({name:'late.gif',mimeType:'image/gif',buffer:gif})
  await page.waitForFunction(()=>!!window.rejectUpload)
  assert.equal(await page.locator('#meme-asset-input').inputValue(),'')
  usage={used:3,limit:60,remaining:57}
  await page.evaluate(()=>window.identity.user={id:'bob'})
  assert.equal(await loop.isChecked(),true)
  assert.equal(await page.evaluate(()=>localStorage.getItem('cdzl:meme:loop:bob')),null)
  await page.getByText('今日 3 / 60 · 剩余 57').waitFor()
  await page.locator('.result-preview').waitFor({state:'detached'})
  await page.evaluate(()=>window.rejectUpload())
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))))
  assert.equal(await page.getByText('old-upload-error').count(),0)
  assert.equal(await page.locator('.asset-thumb').count(),0)
  storage={assets:{files:0,bytes:0,unknown:0},outputs:{files:0,bytes:0,unknown:0},knownBytes:0}
  await page.getByRole('button',{name:'生成历史'}).click()
  await page.getByText('素材 0 个 · 成品 0 个').waitFor()
  await page.getByText('还没有生成记录').waitFor()
  assert.deepEqual(errors,[])
  console.log('Studio history retry, stale reply, upload, result download and account reset PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
