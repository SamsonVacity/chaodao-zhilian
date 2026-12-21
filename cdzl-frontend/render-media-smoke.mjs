// Offline browser regression: generate a tiny WebM locally and verify decoded pixels and downloaded bytes.
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'
const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const outDir = await mkdtemp(join(tmpdir(), 'cdzl-media-'))
const entry = `
import { createApp, h } from 'vue'
import EpisodeRenders from './components/drama/EpisodeRenders.vue'
const readCatalog = async (projectId, episode) => ({unavailable:0,items:['1','2'].map(n=>({
  projectId,episode,name:'clip-01_00001_.webm',taskId:n+'234567812344abc8123456789abcdef'
}))})
createApp({render:()=>h(EpisodeRenders,{projectId:'demo',episode:'EP001',readCatalog})}).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'media-test',enforce:'pre',
  transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry},
}]})
// Native downloads can bypass Playwright's page routing. Serve both paths
// before Vite's SPA fallback, so the download cannot receive index.html.
const served=[]
let clips=[]
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}},
  plugins:[{name:'offline-media',configurePreviewServer(app){
    app.middlewares.use((req,res,next)=>{
      const u=new URL(req.url,'http://localhost')
      if(u.pathname!=='/api/v1/drama/renders/video')return next()
      const n=clips.findIndex((_,i)=>u.searchParams.get('taskId')===`${i+1}234567812344abc8123456789abcdef`)
      if(n<0||req.method!=='GET'||u.searchParams.get('projectId')!=='demo'||u.searchParams.get('ep')!=='EP001'||u.searchParams.get('name')!=='clip-01_00001_.webm'){
        res.writeHead(404);res.end();return
      }
      const download=u.searchParams.get('download')==='1'
      const bytes=Buffer.from(clips[n])
      const headers={'Content-Type':'video/webm','Cache-Control':'private, no-store','Accept-Ranges':'bytes','Content-Length':bytes.length}
      if(download)headers['Content-Disposition']='attachment; filename="clip-01_00001_.webm"'
      const partial=req.headers.range==='bytes=0-'
      if(partial)headers['Content-Range']=`bytes 0-${bytes.length-1}/${bytes.length}`
      served.push([n,download,partial])
      res.writeHead(partial?206:200,headers);res.end(bytes)
    })
  }}]})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge',headless:true})
  const page=await browser.newPage({serviceWorkers:'block',acceptDownloads:true})
  page.setDefaultTimeout(8000)
  const base=server.resolvedUrls.local[0]
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  clips=await page.evaluate(async()=>{
    const canvas=document.createElement('canvas');canvas.width=96;canvas.height=64
    const ctx=canvas.getContext('2d'), clips=[]
    for(const color of ['#ff0000','#0000ff']) {
      const stream=canvas.captureStream(24)
      const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'})
      const chunks=[]
      recorder.ondataavailable=e=>chunks.push(e.data)
      const stopped=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=reject})
      recorder.start()
      for(let i=0;i<18;i++) {
        ctx.fillStyle=color;ctx.fillRect(0,0,96,64);ctx.fillStyle='white';ctx.fillRect(i,0,2,2)
        await new Promise(requestAnimationFrame)
      }
      recorder.stop();await stopped;stream.getTracks().forEach(track=>track.stop())
      clips.push(Array.from(new Uint8Array(await new Blob(chunks).arrayBuffer())))
    }
    return clips
  })
  await page.route('**/*',async route=>{
    const req=route.request(),u=new URL(req.url())
    if(req.method()!=='GET'||u.origin!==new URL(base).origin)return route.abort()
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return route.continue()
    if(u.pathname!=='/api/v1/drama/renders/video')return route.abort()
    return route.continue()
  })
  await page.goto(base,{waitUntil:'networkidle'})
  const selector=page.locator('.renders select')
  await selector.waitFor();assert.equal(served.length,0)
  for(const n of [0,1]) {
    await selector.selectOption({index:n})
    const video=page.locator('.renders video')
    await video.evaluate(v=>{v.muted=true;v.load()})
    await page.waitForFunction(()=>document.querySelector('video')?.readyState>=2)
    const rgb=await video.evaluate(async v=>{
      await v.play();v.pause()
      const c=document.createElement('canvas').getContext('2d');c.drawImage(v,0,0)
      return Array.from(c.getImageData(40,32,1,1).data)
    })
    assert(rgb[n*2]>200 && rgb[2-n*2]<50)
    const pending=page.waitForEvent('download');await page.locator('.renders a').click()
    const download=await pending
    assert.equal(download.suggestedFilename(),'clip-01_00001_.webm')
    assert((await readFile(await download.path())).equals(Buffer.from(clips[n])), 'Downloaded bytes differ from the selected clip')
    assert(served.some(([index,attachment])=>index===n&&attachment))
    console.log('Batch',n+1,'decoded frame and byte-identical download PASS')
  }
  assert.deepEqual(errors,[])
  console.log('Range responses:',served.filter(row=>row[2]).length)
} finally {
  await browser?.close();server.httpServer.closeAllConnections();await server.close()
}
