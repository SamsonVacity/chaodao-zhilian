const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {ResourceAdminController}=require('./src/resources/resource-admin.controller');
const {reviewMemeStorage}=require('./src/resources/storage-review');
const prefix=process.env.CDZL_PG_FIXTURE;

test('storage backfill previews, charges atomically and never exceeds the budget',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','budget-admin','ledger-integrity','resource-admin-actions'])
    await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  await db.exec(`CREATE TABLE users(id uuid PRIMARY KEY);
    CREATE TABLE meme_assets("userId" uuid,"fileName" text,"sizeBytes" bigint);
    CREATE TABLE meme_generations(id uuid,"userId" uuid,"fileName" text,"sizeBytes" bigint,status text)`);
  const rich=randomUUID(),tight=randomUUID(),unpriced=randomUUID(),actor=randomUUID();
  const generated=randomUUID();
  await db.query('INSERT INTO users VALUES($1),($2),($3)',[rich,tight,unpriced]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity)
    VALUES($1,'storage_bytes',100),($2,'storage_bytes',10)`,[rich,tight]);
  // Two legacy files with no ledger entry, one already charged, one past the per-file cap.
  await db.query(`INSERT INTO meme_assets VALUES($1,'asset-old-a.png',12),($1,'asset-old-b.png',20),
    ($1,'asset-done.png',30),($1,'asset-huge.png',10485761),($2,'asset-tight.png',32)`,[rich,tight]);
  await db.query(`INSERT INTO meme_generations VALUES($1,$2,'result-a.gif',7,'succeeded'),($3,$2,'pending.gif',7,'queued')`,
    [generated,rich,randomUUID()]);
  await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES($1,'storage_bytes','asset:asset-done.png','reserved',30,30),
    ($1,'storage_bytes','asset:asset-done.png','settled',30,0)`,[rich]);
  const manager=conn=>({query:async(sql,args)=>(await conn.query(sql,args)).rows,
    getRepository:()=>({findOne:async({where})=>(await conn.query('SELECT * FROM users WHERE id=$1',[where.id])).rows[0]??null}),
    transaction:(_,run)=>conn.transaction(tx=>run(manager(tx)))});
  const controller=new ResourceAdminController(manager(db));
  const request={user:{id:actor,role:'admin'}};
  const eventsOf=async owner=>(await db.query(`SELECT state,count(*)::int AS n FROM resource_events
    WHERE owner_id=$1 GROUP BY state ORDER BY state`,[owner])).rows;

  const preview=await controller.backfillMemeStorage(request,rich,{dryRun:true});
  assert.equal(preview.dryRun,true);
  assert.equal(preview.count,3);
  assert.equal(preview.totalBytes,'39');
  assert.equal(preview.remaining,'70');
  assert.equal(preview.fits,true);
  assert.deepEqual(preview.candidates.map(r=>[r.operationId,r.bytes]),[
    ['asset:asset-old-a.png','12'],['asset:asset-old-b.png','20'],['output:'+generated,'7']]);
  // Nothing is written by a preview.
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events')).rows[0].n,2);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_admin_actions')).rows[0].n,0);

  await assert.rejects(controller.backfillMemeStorage(request,rich,{confirm:false}),{status:400});
  const result=await controller.backfillMemeStorage(request,rich,{confirm:true});
  assert.deepEqual([result.dryRun,result.charged,result.totalBytes],[false,3,'39']);
  assert.deepEqual(await eventsOf(rich),[{state:'reserved',n:4},{state:'settled',n:4}]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_admin_actions')).rows[0].n,1);
  // The oversized file stays visible as unmetered; backfill refuses to guess at it.
  const report=await reviewMemeStorage(manager(db),rich);
  assert.equal(report.unmeteredFiles,'1');
  assert.equal(report.unmeteredBytes,'10485761');

  const again=await controller.backfillMemeStorage(request,rich,{dryRun:true});
  assert.deepEqual([again.count,again.totalBytes,again.remaining],[0,'0','31']);

  // A budget that cannot absorb the backfill changes nothing at all.
  const tightPreview=await controller.backfillMemeStorage(request,tight,{dryRun:true});
  assert.deepEqual([tightPreview.count,tightPreview.totalBytes,tightPreview.fits],[1,'32',false]);
  await assert.rejects(controller.backfillMemeStorage(request,tight,{confirm:true}),{status:403});
  assert.deepEqual(await eventsOf(tight),[]);

  // No budget configured: report it instead of pretending the charge succeeded.
  const none=await controller.backfillMemeStorage(request,unpriced,{dryRun:true});
  assert.deepEqual([none.remaining,none.fits],[null,null]);
  await assert.rejects(controller.backfillMemeStorage(request,unpriced,{confirm:true}),{status:403});
  await assert.rejects(controller.backfillMemeStorage({user:{id:actor,role:'user'}},rich,{dryRun:true}),{status:403});
});
