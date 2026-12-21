const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {DramaController}=require('./src/drama/drama.controller');
const prefix=process.env.CDZL_PG_FIXTURE;
test('render controller reserves before dispatch and trusts only terminal sidecar results',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','ledger-integrity','render-budget'])await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  const manager={transaction:(_,run)=>db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows}))};
  const req={user:{id:randomUUID()}};
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'drama_video',1)`,[req.user.id]);
  process.env.DRAMA_VIDEO_LEDGER='enabled';t.after(()=>{delete process.env.DRAMA_VIDEO_LEDGER});
  let calls=0,result;
  const controller=new DramaController({json:async path=>{
    if(path==='/api/renders/submit'){calls++;return {taskId:randomUUID().replaceAll('-',''),state:'acknowledged'}}
    assert.equal(path,'/api/renders/reconcile');return result;
  }},{},{manager});
  const scope={projectId:'fixture',ep:'EP01'};
  const submit=()=>controller.submitRender({...scope,confirm:true},req);
  const check=taskId=>controller.reconcileRender({...scope,taskId},req);
  const first=await submit();
  for(const state of ['pending','unconfirmed','registered']){
    result={state,items:[]};await check(first.taskId);await assert.rejects(submit(),{status:403});
  }
  assert.equal(calls,1);
  const receipt={taskId:first.taskId,name:'clip.mp4'};
  for(const items of [[null],[{}],[receipt,{...receipt,taskId:'other'}],[{taskId:first.taskId}],
    [{...receipt,name:' '}],[{...receipt,name:'x'.repeat(256)}]]){
    result={state:'registered',items};
    await assert.rejects(check(first.taskId),{status:502});
  }
  assert.deepEqual((await db.query('SELECT state FROM resource_events')).rows,[{state:'reserved'}]);
  assert.deepEqual((await db.query('SELECT phase FROM resource_render_requests')).rows,[{phase:'acknowledged'}]);
  result={state:'failed',items:[]};await check(first.taskId);await check(first.taskId);
  const second=await submit();
  result={state:'registered',items:['clip.mp4','clip-2.mp4'].map(name=>({taskId:second.taskId,name}))};
  await check(second.taskId);await check(second.taskId);
  await assert.rejects(submit(),{status:403});assert.equal(calls,2);
  assert.deepEqual((await db.query('SELECT state FROM resource_events ORDER BY seq')).rows.map(r=>r.state),['reserved','released','reserved','settled']);
});
