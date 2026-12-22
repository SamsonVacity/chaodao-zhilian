const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {changeResource}=require('./src/resources/ledger');
const {resourceBalances}=require('./src/resources/balances');
const prefix=process.env.CDZL_PG_FIXTURE;
test('balances keep open holds separate from actual usage and preserve exact bytes',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger-integrity.sql'),'utf8'));
  const port=c=>({query:async(sql,args)=>(await c.query(sql,args)).rows});
  const a=randomUUID(),b=randomUUID();
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',9007199254740997),($1,'drama_video',0),($2,'storage_bytes',100)`,[a,b]);
  const apply=(owner,operation,state,units)=>db.transaction(tx=>changeResource(port(tx),{owner,resource:'storage_bytes',operation},state,units));
  await apply(a,'one','reserved',10);await apply(a,'one','settled',4);
  await apply(a,'two','reserved',8);await apply(a,'two','released',0);
  await apply(a,'three','reserved',3);await apply(b,'three','reserved',60);
  assert.deepEqual(await resourceBalances(port(db),a),[
    {resource:'drama_video',period:'lifetime',capacity:'0',reserved:'0',settled:'0',remaining:'0'},
    {resource:'storage_bytes',period:'lifetime',capacity:'9007199254740997',reserved:'3',settled:'4',remaining:'9007199254740990'}]);
  assert.equal((await resourceBalances(port(db),b))[0].remaining,'40');
  assert.deepEqual(await resourceBalances(port(db),randomUUID()),[]);
  await db.query(`UPDATE resource_budgets SET capacity=2 WHERE owner_id=$1 AND resource='storage_bytes'`,[a]);
  assert.equal((await resourceBalances(port(db),a))[1].remaining,'0');
  await assert.rejects(resourceBalances({query:assert.fail},' '),{status:400});
});
