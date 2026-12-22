const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {LogsService}=require('./src/logs/logs.service');
const prefix=process.env.CDZL_PG_FIXTURE;

function service(db) {
  return new LogsService({manager:{query:async(sql,args)=>(await db.query(sql,args)).rows}});
}

test('owner usage separates reported, estimated and unknown model consumption',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-usage.sql'),'utf8'));
  const owner=randomUUID(),peer=randomUUID();
  const rows=[
    [randomUUID(),owner,'drama',null,null,'model-a','chat',true,'tokens',10,'reported','0.1'],
    [randomUUID(),owner,'drama','drama:p:story','job-1','model-a','chat',true,'tokens',5,'estimated','0.05'],
    [randomUUID(),owner,'meme',null,null,'model-a','image',true,'images',2,'reported','0.4'],
    [randomUUID(),owner,'meme',null,null,'model-a','chat',true,'tokens',null,'unknown',null],
    [randomUUID(),owner,'meme',null,null,'model-b','chat',true,'tokens',7,'reported',null],
    [randomUUID(),peer,'drama',null,null,'peer-model','chat',true,'tokens',999,'reported','9'],
  ];
  for(const row of rows) {
    await db.query(`INSERT INTO resource_model_usage
      (event_id,owner_id,app,context_tag,task_ref,model,kind,success,unit,quantity,source,rated_cost)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,row);
  }
  const usage=await service(db).getResourceUsageByOwner({owner});
  assert.equal(usage.available,true);
  assert.deepEqual(usage.totals,{requests:'5',succeeded:'5',tokenQuantity:'22',imageQuantity:'2',
    estimatedTokenQuantity:'5',unknownQuantityRequests:'1',ratedCost:'0.55',unknownCostRequests:'2',
    lastUsed:usage.totals.lastUsed});
  assert.ok(usage.totals.lastUsed);
  const byModel=[...usage.byModel].sort((a,b)=>`${a.model}|${a.kind}|${a.unit}`.localeCompare(`${b.model}|${b.kind}|${b.unit}`));
  assert.deepEqual(byModel.map(r=>[r.model,r.kind,r.unit,r.requests,r.quantity,r.estimatedQuantity,
    r.unknownQuantityRequests,r.ratedCost,r.unknownCostRequests]),[
    ['model-a','chat','tokens','3','15','5','1','0.15','1'],
    ['model-a','image','images','1','2','0','0','0.4','0'],
    ['model-b','chat','tokens','1','7','0','0','0','1'],
  ]);
  const byApp=[...usage.byApp].sort((a,b)=>a.app.localeCompare(b.app));
  assert.deepEqual(byApp.map(r=>[r.app,r.requests,r.ratedCost]),[['drama','2','0.15'],['meme','3','0.4']]);
  assert.equal(usage.recent.length,5);
  assert.ok(usage.recent.every(r=>r.id && r.model && r.createdAt));
  assert.ok(usage.recent.every(r=>!String(r.id).includes(peer)));
  // Range filters shrink to zero instead of returning peer rows.
  const future={...(await service(db).getResourceUsageByOwner({owner,startDate:new Date(Date.now()+86400000).toISOString()}))};
  assert.equal(future.totals.requests,'0');
  assert.deepEqual(future.recent,[]);
});

test('missing usage ledger is reported as unavailable, bad inputs as 400',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  const empty=await service(db).getResourceUsageByOwner({owner:randomUUID()});
  assert.equal(empty.available,false);
  assert.equal(empty.totals.requests,'0');
  assert.deepEqual(empty.byModel,[]);
  await assert.rejects(service(db).getResourceUsageByOwner({owner:'not-a-uuid'}),{status:400});
  await assert.rejects(service(db).getResourceUsageByOwner({owner:randomUUID(),startDate:'nope'}),{status:400});
});
