const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {Module}=require('@nestjs/common');
const {NestFactory}=require('@nestjs/core');
const {DataSource}=require('typeorm');
const {ResourceSelfController}=require('./src/resources/resource-self.controller');
const prefix=process.env.CDZL_PG_FIXTURE;
test('personal balance HTTP endpoint scopes to principal and distinguishes unavailable ledger from empty budgets',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  const manager={query:async(sql,args)=>(await db.query(sql,args)).rows};
  class Fixture {}
  Module({controllers:[ResourceSelfController],providers:[{provide:DataSource,useValue:{manager}}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());app.setGlobalPrefix('api/v1');
  let principal;
  app.use((req,res,next)=>{req.user=principal;next()});
  await app.listen(0,'127.0.0.1');
  const a=randomUUID(),b=randomUUID();
  const get=async status=>{
    const res=await fetch((await app.getUrl())+'/api/v1/resources/me/balances?owner='+b+'&userId='+b);
    assert.equal(res.status,status);
    if(status===200)assert.equal(res.headers.get('cache-control'),'private, no-store');
    return res.json();
  };
  await get(401);principal={id:a,role:'admin'};await get(503);
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  assert.deepEqual(await get(200),[]);
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'meme_generation',3),($2,'storage_bytes',9007199254740997)`,[a,b]);
  assert.deepEqual(await get(200),[{resource:'meme_generation',period:'lifetime',capacity:'3',reserved:'0',settled:'0',remaining:'3'}]);
  principal={id:b,role:'user'};
  assert.equal((await get(200))[0].remaining,'9007199254740997');
});
