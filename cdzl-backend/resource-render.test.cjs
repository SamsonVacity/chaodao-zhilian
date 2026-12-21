const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {reserveRender,bindRender,closeRender}=require('./src/drama/render-budget');
const prefix=process.env.CDZL_PG_FIXTURE;
test('render holds survive ambiguous submission and close once for matching owner and episode',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','ledger-integrity','render-budget'])await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  const locks=[];
  const manager={transaction:(_,run)=>db.transaction(tx=>run({query:async(sql,args)=>{
    if(/FOR UPDATE/.test(sql))locks.push(sql.match(/FROM (\w+)/)[1]);
    return (await tx.query(sql,args)).rows;
  }}))};
  const scope={owner:randomUUID(),project:'fixture',episode:'EP01'};
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'drama_video',2)`,[scope.owner]);
  const op=await reserveRender(manager,scope);
  await assert.rejects(reserveRender(manager,scope),{status:409});
  const task=randomUUID().replaceAll('-','');
  await bindRender(manager,scope,op,task,'unconfirmed');
  for(const change of [{owner:randomUUID()},{project:'other'},{episode:'EP02'}]){
    assert.equal(await closeRender(manager,{...scope,...change},task,'released'),false);
  }
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events')).rows[0].n,1);
  locks.length=0;
  assert.equal(await closeRender(manager,scope,task,'released'),true);
  assert.deepEqual(locks.slice(0,2),['resource_budgets','resource_render_requests']);
  locks.length=0;
  assert.equal(await closeRender(manager,scope,task,'released'),false);
  assert.deepEqual(locks,['resource_budgets','resource_render_requests']);
  const next=await reserveRender(manager,scope);
  await bindRender(manager,scope,next,'next','acknowledged');
  assert.equal(await closeRender(manager,scope,'next','settled'),true);
  await assert.rejects(closeRender(manager,scope,'next','released'),{status:409});
  assert.deepEqual((await db.query('SELECT count(*)::int AS n,sum(delta)::int AS used FROM resource_events')).rows,[{n:4,used:1}]);
});
