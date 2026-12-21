import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'home-grants-'))
const entry=`import {createApp} from 'vue';import {createPinia} from 'pinia';import {RouterView} from 'vue-router';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import router from './router';window.nav=router;createApp(RouterView).use(createPinia()).use(router).use(ElementPlus).mount('#app')`
const mocks={
  '/src/stores/auth.ts':`import {reactive} from 'vue';window.actor=reactive({user:{id:'alice',role:'user',username:'alice'},isLoggedIn:true,init(){}});export const useAuthStore=()=>window.actor`,
  '/src/api/drama.ts':`window.projectReads=[];export async function listDramaProjects(){const id=window.actor.user.id;window.projectReads.push(id);return {projects:[{id:'demo',title:'project-'+id}]}}`,
  '/src/constants/services.ts':`export const defaultServices=['drama-workshop','meme-studio'].map(id=>({id,name:id,tags:[],available:true,description:'fixture'}));export const loadHomeServices=async()=>defaultServices`,
  '/src/api/request.ts':`window.access='denied';export default {async get(path){if(path!=='/permissions/me/workshops')throw Error('unexpected request');return ['drama','meme'].map(app=>({app,configured:true,level:window.access==='denied'?null:window.access,canRead:window.access!=='denied',canWrite:window.access==='write'}))}}`,
}
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'home-auth-fixture',enforce:'pre',transform(code,id){
 id=id.replaceAll('\\','/');if(id.endsWith('/src/main.ts'))return entry
 if(id.endsWith('/src/router/index.ts'))return code.replace(/import\('@\/views\/(?!HomeView)[^']+\.vue'\)/g,`Promise.resolve({default:{render:()=>null}})`)
 if(id.endsWith('/src/components/NotificationBell.vue')||id.endsWith('/src/components/HomeAuthPanel.vue'))return '<template><span /></template>'
 for(const [path,source] of Object.entries(mocks))if(id.endsWith(path))return source
}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
 browser=await chromium.launch({channel:'msedge'})
 const base=server.resolvedUrls.local[0],page=await browser.newPage({serviceWorkers:'block'})
 page.setDefaultTimeout(5000)
 const errors=[];page.on('pageerror',e=>errors.push(e.message))
 await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin && (u.pathname==='/'||u.pathname.startsWith('/assets/'))?r.continue():r.abort()})
 await page.goto(base,{waitUntil:'networkidle'})
 await page.locator('.hv-bcard-drama-workshop').getByText('尚未授权').waitFor()
 assert.deepEqual(await page.evaluate(()=>window.projectReads),[])
 await page.keyboard.press('Control+k')
 const search=page.locator('.hv-palette input')
 await search.fill('drama-workshop')
 const denied=page.locator('.hv-pal-item').filter({hasText:'drama-workshop'}).first()
 await denied.waitFor()
 assert.equal(await denied.getAttribute('aria-disabled'),'true')
 await page.keyboard.press('Escape')
 await search.waitFor({state:'detached'})
 const go=path=>page.evaluate(async path=>{await window.nav.push(path);return window.nav.currentRoute.value.path},path)
 assert.equal(await go('/meme'),'/')
 assert.equal(await go('/drama/demo?tab=source'),'/')
 await page.evaluate(()=>window.access='read')
 await page.getByText('刷新权限',{exact:true}).click()
 await page.getByText('project-alice',{exact:true}).waitFor()
 assert.equal(await page.locator('.new-project').count(),0)
 await page.keyboard.press('Control+k')
 await search.fill('project-alice')
 await page.locator('.hv-pal-item').filter({hasText:'project-alice'}).first().click()
 await page.waitForFunction(()=>window.nav.currentRoute.value.path==='/drama/demo')
 await go('/')
 await page.getByText('project-alice',{exact:true}).waitFor()
 console.log('palette access state and recent project navigation PASS')
 assert.equal(await go('/drama?create=1'),'/')
 assert.equal(await go('/drama/demo'),'/drama/demo')
 await go('/')
 await page.evaluate(()=>{window.access='write';window.actor.user={id:'bob',role:'user',username:'bob'}})
 await page.locator('.new-project').waitFor()
 await page.getByText('project-bob',{exact:true}).waitFor()
 assert.equal(await page.getByText('project-alice',{exact:true}).count(),0)
 await page.evaluate(()=>{window.access='denied';window.dispatchEvent(new Event('online'))})
 await page.locator('.hv-bcard-drama-workshop').getByText('尚未授权').waitFor()
 assert.equal(await page.locator('.hv-recent-row,.new-project').count(),0)
 const reads=await page.evaluate(()=>window.projectReads.length)
 await page.keyboard.press('Control+k')
 await search.fill('project-bob')
 assert.equal(await page.locator('.hv-pal-item').filter({hasText:'project-bob'}).count(),0)
 await page.keyboard.press('Escape')
 assert.equal(await page.evaluate(()=>window.projectReads.length),reads)
 await page.evaluate(()=>{window.access='write';window.dispatchEvent(new Event('online'))})
 await page.locator('.new-project').waitFor()
 assert.equal(await go('/drama?create=1'),'/drama')
 await page.evaluate(()=>window.actor.isLoggedIn=false)
 assert.equal(await go('/meme'),'/login')
 assert.equal(await page.evaluate(()=>window.nav.currentRoute.value.query.redirect),'/meme')
 assert.deepEqual(errors,[])
 console.log('Home cards, project gating, direct routes, creation intent, switch and guest redirect PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
