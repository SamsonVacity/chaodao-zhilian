const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {reserveRender}=require('./src/drama/render-budget');
const prefix=process.env.CDZL_PG_FIXTURE;

test('render submission records the requested generation spec',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/resources/render-budget.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/resources/render-budget-spec.sql'),'utf8'));
  const owner=randomUUID();
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity,period)
    VALUES ($1,'drama_video',10,'lifetime')`,[owner]);
  const manager={transaction:(_,run)=>
    db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows}))};

  const withSpec=await reserveRender(manager,
    {owner,project:'p1',episode:'EP01',spec:'9:16',durationSeconds:60});
  const row=(await db.query(`SELECT spec,duration_seconds::int AS duration
    FROM resource_render_requests WHERE owner_id=$1 AND operation_id=$2`,[owner,withSpec])).rows[0];
  assert.deepEqual([row.spec,row.duration],['9:16',60]);

  // 拿不到规格时记 null，不编造数值
  const bare=await reserveRender(manager,{owner,project:'p1',episode:'EP02'});
  const bareRow=(await db.query(`SELECT spec,duration_seconds
    FROM resource_render_requests WHERE operation_id=$1`,[bare])).rows[0];
  assert.deepEqual([bareRow.spec,bareRow.duration_seconds],[null,null]);

  // 升级脚本可以对已有表重复执行
  await db.exec(readFileSync(join(__dirname,'src/resources/render-budget-spec.sql'),'utf8'));
});
