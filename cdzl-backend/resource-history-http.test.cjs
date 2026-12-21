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
test('personal event history keeps bigint pagination and account scope',{skip:!prefix},async t=>{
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
  const get=async(status,suffix='')=>{
    const r=await fetch((await app.getUrl())+'/api/v1/resources/me/history?owner='+b+suffix);
    assert.equal(r.status,status);
    if(status===200)assert.equal(r.headers.get('cache-control'),'private, no-store');
    return r.json();
  };
  await get(401);principal={id:a};await get(503);
  for(const bad of ['0','-1','9223372036854775808','1&before=2'])await get(400,'&before='+bad);
  for(const file of ['ledger.sql','ledger-integrity.sql'])await db.exec(readFileSync(join(__dirname,'src/resources',file),'utf8'));
  assert.deepEqual(await get(200),{items:[],nextBefore:null});
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'drama_video',200),($2,'drama_video',200)`,[a,b]);
  await db.exec('ALTER SEQUENCE resource_events_seq_seq RESTART WITH 9007199254740997');
  const insert=(owner,key,state,units,delta)=>db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta) VALUES ($1,'drama_video',$2,$3,$4,$5)`,[owner,key,state,units,delta]);
  await insert(b,'peer','reserved',1,1);
  for(let i=0;i<16;i++){
    await insert(a,'task'+i,'reserved',5,5);
    await insert(a,'task'+i,i%2?'released':'settled',i%2?0:3,i%2?-5:-2);
  }
  const first=await get(200);assert.equal(first.items.length,30);
  assert.equal(first.nextBefore,'9007199254741000');
  assert.equal(first.items[0].delta,'-5');assert.equal(first.items[2].units,'3');
  await insert(a,'new','reserved',2,2);
  const last=await get(200,'&before='+first.nextBefore);
  assert.equal(last.nextBefore,null);assert.equal(last.items.length,2);
  const all=first.items.concat(last.items);
  assert.equal(new Set(all.map(r=>r.id)).size,32);
  assert.ok(all.every(r=>r.operationId.startsWith('task')));
});
