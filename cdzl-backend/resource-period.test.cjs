const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {changeResource}=require('./src/resources/ledger');
const {resourceBalances}=require('./src/resources/balances');
const prefix=process.env.CDZL_PG_FIXTURE;
test('Shanghai periods follow reservation time; late results never charge or credit a new period',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','budget-period','ledger-integrity'])await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  await db.exec(`SET TIME ZONE 'America/New_York'`);
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows});
  const owner=randomUUID();
  await assert.rejects(db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',10,'daily')`,[owner]),{code:'23514'});
  for(const [resource,period,unit] of [['drama_video','monthly','month'],['meme_generation','daily','day']]){
    await db.query('INSERT INTO resource_budgets VALUES ($1,$2,3,$3)',[owner,resource,period]);
    const change=(operation,state,n)=>db.transaction(tx=>changeResource(port(tx),{owner,resource,operation},state,n));
    const balance=async()=> (await resourceBalances(port(db),owner)).find(r=>r.resource===resource);
    for(const [op,offset] of [['late',-1],['refund',-1],['boundary',0]]){
      await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta,created_at)
        VALUES ($1,$2,$3,'reserved',1,1,date_trunc($4,statement_timestamp(),'Asia/Shanghai')+$5::int*interval '1 second')`,[owner,resource,op,unit,offset]);
    }
    assert.equal((await balance()).remaining,'2');
    await change('late','settled',1);await change('refund','released',0);
    await change('now','reserved',2);
    await assert.rejects(change('more','reserved',1),{status:403});
    await change('now','settled',1);
    assert.deepEqual(await balance(),{resource,period,capacity:'3',reserved:'1',settled:'1',remaining:'1'});
    await change('more','reserved',1);
    assert.equal((await balance()).remaining,'0');
  }
});
