// Run after npm run build. Requires playwright-core (or PW_HOME pointing to Playwright CLI).
import { createRequire } from 'node:module'
import { strict as assert } from 'node:assert'
import { preview } from 'vite'

const require = createRequire(import.meta.url)
const { chromium } = require(require.resolve('playwright-core', { paths: [process.env.PW_HOME || process.cwd()] }))
const server = await preview({ preview: { host: '127.0.0.1', port: 0, open: false, proxy: {} } })
let browser
try {
  const base = server.resolvedUrls.local[0]
  browser = await chromium.launch({ headless: true, channel: process.env.PW_CHANNEL || 'msedge' })
  const page = await browser.newPage({ serviceWorkers: 'block', reducedMotion: 'reduce' })
  page.setDefaultTimeout(6000)
  const errors = []
  page.on('pageerror', error => errors.push(error.name))
  await page.route('**/*', route => {
    const req = route.request()
    const url = new URL(req.url())
    if (req.method() !== 'GET' || url.origin !== new URL(base).origin) return route.abort()
    if (url.pathname === '/api/v1/admin/services/starfield/visible') return route.fulfill({ json: [] })
    if (url.pathname === '/' || url.pathname.startsWith('/assets/')) return route.continue()
    return route.abort()
  })
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 850 })
    await page.goto(base, { waitUntil: 'domcontentloaded' })
    const trigger = page.locator('.hv-search-trigger')
    await trigger.waitFor()
    assert.equal(await page.locator('.global-starfield-bg').count(), 0)
    assert.equal(await page.locator('a[href="/login"]').count(), 1)
    assert.equal(await page.locator('.hv-bcard').first().evaluate(el => el.classList.contains('hv-bcard-off')), false)
    assert.equal(await page.locator('.hv-main').evaluate(el => el.scrollWidth - el.clientWidth), 0)
    await trigger.focus()
    await page.keyboard.press('Enter')
    const input = page.locator('.hv-palette input:focus')
    await input.waitFor()
    await input.fill('短剧工坊')
    assert.equal(await page.locator('.hv-pal-item').count(), 1)
    await page.keyboard.press('Shift+Tab')
    assert(await page.evaluate(() => !!document.activeElement.closest('.hv-palette')))
    await page.keyboard.press('Escape')
    await page.locator('.hv-palette').waitFor({ state: 'hidden' })
    assert(await trigger.evaluate(el => el === document.activeElement))
    await page.locator('.hv-bcard-off').first().click()
    await page.locator('.hv-sheet-x:focus').waitFor()
    await page.keyboard.press('Control+k')
    assert.equal(await page.locator('[role=dialog]:visible').count(), 1)
    await page.keyboard.press('Escape')
    await page.locator('.hv-sheet').waitFor({ state: 'hidden' })
    console.log(`${width}px guest smoke PASS`)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser?.close()
  server.httpServer.closeAllConnections()
  await server.close()
}
