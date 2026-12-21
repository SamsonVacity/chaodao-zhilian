import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME || process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'bell-'))
const entry=`import {createApp} from 'vue';import {createRouter,createMemoryHistory} from 'vue-router';import ElementPlus from 'element-plus';import 'element-plus/dist/index.css';import Bell from './components/NotificationBell.vue';createApp(Bell).use(createRouter({history:createMemoryHistory(),routes:[{path:'/',component:Bell}]})).use(ElementPlus).mount('#app')`
const mocks={
  '/src/stores/auth.ts':`import {reactive} from 'vue';window.member=reactive({isLoggedIn:false,user:null,token:''});export const useAuthStore=()=>window.member`,
  '/src/utils/websocket.ts':`window.sessions=[];export const wsManager={connect(_,token){const s={token,on(k,f){this[k]=f},off(k,f){if(this[k]===f)delete this[k]}};window.sessions.push(s);return s},disconnect(){window.sessions.at(-1).closed=true}}`,
  '/src/api/notifications.ts':`window.reads=[];export const fetchNotifications=()=>new Promise((resolve,reject)=>window.reads.push({resolve,reject}));export const fetchUnreadCount=async()=>1;export const markRead=async()=>{};export const markAllRead=markRead,removeNotification=markRead`,
}
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'bell-test',enforce:'pre',transform(_,id){id=id.replaceAll('\\','/');if(id.endsWith('/src/main.ts'))return entry;for(const [path,code] of Object.entries(mocks))if(id.endsWith(path))return code}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:'msedge'})
  const page=await browser.newPage({serviceWorkers:'block'})
  const base=server.resolvedUrls.local[0]
  page.setDefaultTimeout(5000)
  await page.route('**/*',r=>{const u=new URL(r.request().url());return u.origin===new URL(base).origin && r.request().method()==='GET' && (u.pathname==='/'||u.pathname.startsWith('/assets/'))?r.continue():r.abort()})
  await page.goto(base,{waitUntil:'networkidle'})
  const login=(id,token)=>page.evaluate(([id,token])=>Object.assign(window.member,{user:{id},token,isLoggedIn:true}),[id,token])
  await login('alice','fixture-a')
  await page.waitForFunction(()=>window.sessions.length===1)
  await page.evaluate(()=>window.late=window.sessions[0].notification)
  await login('bob','fixture-b')
  await page.waitForFunction(()=>window.sessions.length===2)
  await page.evaluate(()=>{window.late({id:'old',title:'stale'});window.reads[0].resolve({items:[{id:'old',title:'stale'}]});window.member.token='fixture-renewed'})
  await page.waitForFunction(()=>window.sessions.length===3)
  assert(await page.evaluate(()=>window.sessions.slice(0,2).every(s=>s.closed&&!s.notification&&!s.connect)))
  await page.locator('.bell-btn').click()
  await page.waitForFunction(()=>window.reads.length===4)
  await page.evaluate(()=>window.reads.at(-1).reject(Error('offline')))
  await page.getByText('重新同步').click()
  await page.waitForFunction(()=>window.reads.length===5)
  await page.evaluate(()=>{window.sessions[2].connect();window.reads[5].resolve({items:[{id:'new',title:'fresh'}]});window.reads[4].resolve({items:[{id:'old',title:'stale'}]})})
  await page.getByText('fresh',{exact:true}).waitFor()
  assert.equal(await page.getByText('stale',{exact:true}).count(),0)
  await page.clock.install()
  await page.evaluate(()=>{window.sessions[2].disconnect();window.sessions[2].connect_error()})
  await page.clock.fastForward(61000)
  assert.equal(await page.evaluate(()=>window.reads.length),7)
  await page.evaluate(()=>window.sessions[2].connect())
  await page.clock.fastForward(61000)
  assert.equal(await page.evaluate(()=>window.reads.length),8)
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  assert.equal(await page.evaluate(()=>window.reads.length),9)
  await page.evaluate(()=>window.sessions[2].disconnect())
  await page.evaluate(()=>window.member.isLoggedIn=false)
  await page.waitForFunction(()=>window.sessions[2].closed&&!window.sessions[2].notification)
  await page.clock.fastForward(61000)
  await page.evaluate(()=>window.dispatchEvent(new Event('online')))
  assert.equal(await page.evaluate(()=>window.reads.length),9)
  assert(await page.evaluate(()=>window.sessions.every(s=>!s.disconnect&&!s.connect_error)))
  console.log('offline fallback, reconnect and logout cleanup PASS')
  assert.equal(await page.locator('.bell-btn').count(),0)
  console.log('account switch, token renewal, retry, reconnect, stale response, logout PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
