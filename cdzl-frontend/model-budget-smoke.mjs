import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {mkdtemp} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {build,preview} from 'vite'
const require=createRequire(import.meta.url)
const {chromium}=require(require.resolve('playwright-core',{paths:[process.env.PW_HOME||process.cwd()]}))
const outDir=await mkdtemp(join(tmpdir(),'model-budget-'))
const entry=`import {createApp,h,ref} from 'vue';import {createPinia} from 'pinia';import Panel from './components/ModelBudgetPanel.vue';const owner=ref('');window.select=x=>owner.value=x;createApp({render:()=>h(Panel,{owner:owner.value,key:owner.value||'self'})}).use(createPinia()).mount('#app')`
await build({logLevel:'error',build:{outDir,emptyOutDir:false},plugins:[{name:'budget-fixture',enforce:'pre',transform(_,id){if(id.replaceAll('\\','/').endsWith('/src/main.ts'))return entry}}]})
const server=await preview({build:{outDir},preview:{host:'127.0.0.1',port:0,open:false,proxy:{}}})
let browser
try {
  browser=await chromium.launch({channel:process.env.PW_CHANNEL||'msedge'})
  const page=await browser.newPage({serviceWorkers:'block',viewport:{width:390,height:800}})
  page.setDefaultTimeout(5000)
  const base=server.resolvedUrls.local[0]
  const puts=[]
  const snapshot={available:true,
    budget:{period:'daily',tokenCapacity:'100',imageCapacity:null,revision:'1',
      updatedBy:'admin-id',updatedAt:new Date().toISOString()},
    units:[{unit:'tokens',used:'60',capacity:'100',remaining:'40'},
      {unit:'images',used:'0',capacity:null,remaining:null}]}
  await page.route('**/*',r=>{
    const req=r.request(),u=new URL(req.url())
    if(u.origin!==new URL(base).origin)return r.abort()
    if(req.method()==='GET'&&(u.pathname.endsWith('/budgets/me')||u.pathname.endsWith('/budgets/a')))
      return r.fulfill({json:{code:200,data:snapshot}})
    if(req.method()==='GET'&&u.pathname.endsWith('/budgets/b'))
      return r.fulfill({json:{code:200,data:{available:false,budget:null,units:[]}}})
    if(req.method()==='PUT'&&u.pathname.endsWith('/budgets/a')){
      puts.push(req.postDataJSON())
      if(puts.length>1)return r.fulfill({status:409,json:{message:'conflict'}})
      return r.fulfill({json:{code:200,data:{owner:'a',changed:true,revision:'2',...snapshot}}})
    }
    if(u.pathname==='/'||u.pathname.startsWith('/assets/'))return r.continue()
    return r.abort()
  })
  await page.goto(base)
  const click=name=>page.getByRole('button',{name,exact:true}).click()
  await page.getByText(/周期：每日/).waitFor()
  await page.getByText('已用 60 / 上限 100 · 剩余 40',{exact:true}).waitFor()
  await page.getByText('不限 · 已用 0',{exact:true}).waitFor()
  assert.equal(await page.getByRole('button',{name:'调整额度'}).count(),0)

  // Administrator context: configure, confirm, then hit a revision conflict.
  await page.evaluate(()=>window.select('a'))
  await page.getByRole('button',{name:'调整额度'}).waitFor()
  await click('调整额度')
  await page.getByPlaceholder('非负整数').first().fill('200')
  await page.getByPlaceholder('必填，写入调整历史').fill('fixture change')
  await click('核对修改')
  await page.getByText(/周期 每日 · Token 200 · 图片 不限 · 原因「fixture change」/).waitFor()
  await click('确认保存')
  await page.getByText('额度已保存。').waitFor()
  assert.deepEqual(puts[0],{period:'daily',tokenCapacity:'200',imageCapacity:null,
    reason:'fixture change',revision:'1'})

  await click('调整额度')
  await page.getByPlaceholder('非负整数').first().fill('300')
  await page.getByPlaceholder('必填，写入调整历史').fill('second change')
  await click('核对修改')
  await click('确认保存')
  await page.getByText(/额度已被其他管理员修改，请刷新后重新确认。/).waitFor()
  assert.equal(puts.length,2)
  assert.equal(puts[1].revision,'1')

  await page.evaluate(()=>window.select('b'))
  await page.getByText(/模型额度表尚未创建/).waitFor()
  await page.evaluate(()=>window.select(''))
  await page.getByText(/周期：每日/).waitFor()
  console.log('model budget display, admin edit, confirm, conflict, unavailable and switch PASS')
} finally {await browser?.close();server.httpServer.closeAllConnections();await server.close()}
