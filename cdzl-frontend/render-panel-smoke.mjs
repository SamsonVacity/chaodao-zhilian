// Run from cdzl-frontend with PW_HOME pointing to an installed Playwright CLI.
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build, preview } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const outDir = await mkdtemp(join(tmpdir(), 'cdzl-render-panel-'))
const entry = `
import { createApp, h, ref } from 'vue'
import EpisodeRenders from './components/drama/EpisodeRenders.vue'
import './assets/styles/drama-theme.css'
const episode = ref('EP001')
const writable = ref(false)
window.setWritable = value => { writable.value = value }
window.switchEpisode = ep => { episode.value = ep }
window.pending = []
const readCatalog = (projectId, ep, signal) => new Promise((resolve, reject) => {
  window.pending.push({resolve, reject, signal, ep, projectId})
})
createApp({render: () => h('div', {class:'drama-root','data-drama-theme':'dark'}, [
  h(EpisodeRenders, {writable:writable.value, projectId:'demo', episode:episode.value, readCatalog})
])}).mount('#app')`
await build({ logLevel: 'error', build: { outDir, emptyOutDir: false }, plugins: [{
  name: 'render-panel-fixture', enforce: 'pre',
  transform(code, id) { if (id.replaceAll('\\', '/').endsWith('/src/main.ts')) return entry },
}] })
const server = await preview({ build: { outDir }, preview: { host: '127.0.0.1', port: 0, open: false, proxy: {} } })
let browser
try {
  browser = await chromium.launch({ channel: process.env.PW_CHANNEL || 'msedge', headless: true })
  const base = server.resolvedUrls.local[0]
  const ids = ['1234567812344abc8123456789abcdef','2234567812344abc8123456789abcdef']
  const records = ids.map(taskId => ({projectId:'demo',episode:'EP001',taskId,name:'clip-01_00001_.webm'}))
  for (const width of [1440,390,320]) {
    const page = await browser.newPage({viewport:{width,height:800},serviceWorkers:'block'})
    page.setDefaultTimeout(5000)
    const errors = [], media = []
    page.on('pageerror', e => errors.push(e.name))
    await page.route('**/*', route => {
      const req = route.request(), u = new URL(req.url())
      if (u.origin !== new URL(base).origin || req.method() !== 'GET') return route.abort()
      if (u.pathname === '/api/v1/drama/renders/video') {
        media.push(u)
        return route.fulfill({status:404,body:''})
      }
      if (u.pathname === '/' || u.pathname.startsWith('/assets/')) return route.continue()
      return route.abort()
    })
    await page.goto(base, {waitUntil:'networkidle'})
    const reply = async (i, items) => {
      await page.waitForFunction(n => !!window.pending[n], i)
      await page.evaluate(([n, data]) => window.pending[n].resolve({items:data,unavailable:0,templateStatus:'compatible',jobs:[],unreadableJobs:0}), [i,items])
    }
    await reply(0, records)
    const picker = page.locator('.renders select'), player = page.locator('.renders video')
    await picker.waitFor()
    assert.equal(media.length,0)
    await picker.selectOption({index:1})
    const video = new URL(await player.getAttribute('src'),base)
    const link = new URL(await page.locator('.renders a').getAttribute('href'),base)
    assert.equal(video.searchParams.get('taskId'),ids[1])
    assert.equal(link.searchParams.get('download'),'1')
    link.searchParams.delete('download')
    assert.equal(link.href,video.href)
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0)
    await player.evaluate(el => el.load())
    await page.locator('.renders [role=alert]').waitFor()
    assert.equal(media.at(-1).href,video.href)
    const refresh = page.getByRole('button', {name:'刷新', exact:true})
    const generate = page.getByRole('button', {name:'生成本集视频', exact:true})
    assert.equal(await generate.count(),0)
    await page.evaluate(()=>window.setWritable(true))
    await generate.click()
    await page.getByText('确认提交一次',{exact:true}).waitFor()
    await page.evaluate(()=>window.setWritable(false))
    assert.equal(await page.getByText('确认提交一次',{exact:true}).count(),0)
    assert.equal(await page.locator('.renders a').count(),1)
    await page.evaluate(()=>window.setWritable(true))
    await generate.waitFor()
    assert.equal(await page.getByText('确认提交一次',{exact:true}).count(),0)
    await generate.click()
    await page.getByText(/可能消耗算力或产生费用/).waitFor()
    assert.equal(await page.getByRole('button',{name:'确认提交一次'}).count(),1)
    await page.getByRole('button',{name:'取消',exact:true}).click()
    await generate.waitFor()
    assert.equal(await page.evaluate(()=>window.pending.length),1)
    await refresh.click()
    await page.waitForFunction(()=>!!window.pending[1])
    await page.evaluate(()=>window.switchEpisode('EP002'))
    await reply(2,[])
    await page.getByText('本集还没有已登记的成片。').waitFor()
    assert(await page.evaluate(()=>window.pending[1].signal.aborted))
    await reply(1,records)
    assert.equal(await player.count(),0)
    await refresh.click()
    await page.waitForFunction(()=>!!window.pending[3])
    await page.evaluate(()=>window.pending[3].reject(new Error('offline')))
    await page.getByText('成片列表暂时无法读取，请刷新重试。').waitFor()
    await refresh.click()
    await reply(4,[{...records[0],episode:'EP002'}])
    await picker.waitFor()
    assert.equal(new URL(await player.getAttribute('src'),base).searchParams.get('ep'),'EP002')
    assert.deepEqual(errors,[])
    console.log(width,'batch selection, download link, missing video, stale response, retry PASS')
    await page.close()
  }
} finally {
  await browser?.close()
  server.httpServer.closeAllConnections()
  await server.close()
}
