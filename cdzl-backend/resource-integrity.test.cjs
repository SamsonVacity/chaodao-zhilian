const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {changeResource}=require('./src/resources/ledger');
const prefix=process.env.CDZL_PG_FIXTURE;
test('append-only SQL rejects orphan, mismatched and duplicate terminal events',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const file of ['ledger.sql','ledger-integrity.sql','ledger-integrity.sql']){
    await db.exec(readFileSync(join(__dirname,'src/resources',file),'utf8'));
  }
  const owner=randomUUID(),other=randomUUID(),resource='drama_video';
  await db.query('INSERT INTO resource_budgets VALUES ($1,$3,10),($2,$3,10)',[owner,other,resource]);
  const insert=(id,state,units,delta)=>db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,$2,'job',$3,$4,$5)`,[id,resource,state,units,delta]);
  const change=(state,n)=>db.transaction(tx=>changeResource({query:async(sql,args)=>(await tx.query(sql,args)).rows},
    {owner,resource,operation:'job'},state,n));
  await assert.rejects(insert(owner,'settled',1,0),{code:'23514'});
  await assert.rejects(insert(owner,'reserved',5,4),{code:'23514'});
  await change('reserved',5);
  await assert.rejects(insert(other,'released',0,-5),{code:'23514'});
  await assert.rejects(insert(owner,'released',0,-4),{code:'23514'});
  await assert.rejects(insert(owner,'released',1,-4),{code:'23514'});
  await assert.rejects(insert(owner,'settled',6,1),{code:'23514'});
  await change('settled',3);
  assert.equal((await change('settled',3)).applied,false);
  await assert.rejects(insert(owner,'released',0,-5),{code:'23505'});
  await assert.rejects(db.query('UPDATE resource_events SET delta=0'),{code:'23514'});
  await assert.rejects(db.query('DELETE FROM resource_events'),{code:'23514'});
  assert.deepEqual((await db.query('SELECT count(*)::int AS n,sum(delta)::int AS used FROM resource_events')).rows,[{n:2,used:3}]);
});
