const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {checkModelBudget}=require('./src/proxy/model-budget');
const prefix=process.env.CDZL_PG_FIXTURE;

function checker(db) {
  return (owner,unit,needed)=>checkModelBudget(
    {query:async(sql,args)=>(await db.query(sql,args)).rows},{owner,unit,needed});
}

test('model budget admits or refuses by measured usage without a budget table present',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const bare=new PGlite('memory://');t.after(()=>bare.close());
  // Budget schema not created yet: enforcement must stay open, not break the gateway.
  const missing=checker(bare);
  const absent=await missing(randomUUID(),'tokens',10);
  assert.deepEqual([absent.available,absent.allowed],[false,true]);

  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-budget.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-usage.sql'),'utf8'));
  const daily=randomUUID(),lifetime=randomUUID(),imageOnly=randomUUID(),none=randomUUID();
  await db.query(`INSERT INTO resource_model_budgets(owner_id,period,token_capacity,image_capacity)
    VALUES($1,'daily',100,NULL),($2,'lifetime',10,NULL),($3,'daily',NULL,20)`,
    [daily,lifetime,imageOnly]);
  const usage=async(owner,unit,quantity,created)=>db.query(`INSERT INTO resource_model_usage
    (event_id,owner_id,model,kind,success,unit,quantity,source,created_at)
    VALUES($1,$2,'m','chat',true,$3,$4,'reported',$5)`,[randomUUID(),owner,unit,quantity,created]);
  // Old usage outside the daily window must not count; lifetime budgets count it.
  await usage(daily,'tokens',1000,new Date(Date.now()-2*86400000));
  await usage(daily,'tokens',60,new Date());
  await usage(lifetime,'tokens',1000,new Date(Date.now()-2*86400000));
  await usage(imageOnly,'images',9,new Date());
  await usage(imageOnly,'tokens',9,new Date());

  const check=checker(db);
  const within=await check(daily,'tokens',40);
  assert.deepEqual([within.available,within.used,within.capacity,within.remaining,within.allowed],
    [true,'60','100','40',true]);
  const over=await check(daily,'tokens',41);
  assert.deepEqual([over.used,over.remaining,over.allowed],['60','40',false]);

  const aged=await check(lifetime,'tokens',1);
  assert.deepEqual([aged.used,aged.capacity,aged.allowed],['1000','10',false]);

  // No budget row: unlimited.
  assert.equal((await check(none,'tokens',999999)).allowed,true);
  // A NULL capacity means unlimited for that unit only.
  assert.equal((await check(daily,'images',1000)).allowed,true);
  assert.equal((await check(imageOnly,'tokens',1)).allowed,true);

  // Image budgets count the requested image count before dispatch.
  assert.equal((await check(imageOnly,'images',11)).allowed,true);
  assert.equal((await check(imageOnly,'images',12)).allowed,false);

  // Bad inputs never throw and never block.
  assert.equal((await check('not-a-uuid','tokens',1)).allowed,true);
  assert.equal((await check(randomUUID(),'tokens',-1)).allowed,true);
});
