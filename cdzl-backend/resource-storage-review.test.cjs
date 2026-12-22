const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {ResourceAdminController}=require('./src/resources/resource-admin.controller');
const {changeResource}=require('./src/resources/ledger');
const prefix=process.env.CDZL_PG_FIXTURE;
test('storage review separates legacy files, unknown sizes, conflicts and unmatched charges',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','ledger-integrity'])await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  await db.exec(`CREATE TABLE meme_assets ("userId" uuid,"fileName" text,"sizeBytes" bigint);
    CREATE TABLE meme_generations (id uuid,"userId" uuid,"fileName" text,"sizeBytes" bigint,status text)`);
  const owner=randomUUID(),peer=randomUUID(),id=randomUUID();
  await db.query(`INSERT INTO meme_assets VALUES ($1,'asset-old',20),($1,'asset-unknown',NULL),
    ($1,'asset:wrong',12),($1,'asset-01234567-89ab-cdef-0123-456789abcdef.png',15),($2,'asset-old',999)`,[owner,peer]);
  await db.query(`INSERT INTO meme_generations VALUES ($1,$2,'result',10,'succeeded'),($3,$2,'bad',200,'failed')`,[id,owner,randomUUID()]);
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',100)`,[owner]);
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows,getRepository:()=>({existsBy:async()=>true})});
  for(const operation of ['asset:wrong','asset:gone','output:'+id])await db.transaction(async tx=>{
    for(const state of ['reserved','settled'])await changeResource(port(tx),{owner,resource:'storage_bytes',operation},state,10);
  });
  const controller=new ResourceAdminController({transaction:(_,run)=>db.transaction(tx=>run(port(tx)))});
  await assert.rejects(controller.storageReview({user:{id:owner,role:'user'}},owner),{status:403});
  const summary=await controller.storageReview({user:{id:peer,role:'admin'}},owner);
  assert.deepEqual(summary,{owner,registeredFiles:'5',knownBytes:'57',unknownSizes:'1',settledBytes:'30',
    unmeteredFiles:'3',unmeteredBytes:'37',orphans:[{name:'asset-01234567-89ab-cdef-0123-456789abcdef.png',sizeBytes:15}],
    unmatchedCharges:'1',conflicts:'1'});
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events')).rows[0].n,6);
});
