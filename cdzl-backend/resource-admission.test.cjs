const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {admitResourceTask}=require('./src/resources/admission');
const prefix=process.env.CDZL_PG_FIXTURE;
test('task and reservation commit together; replay never creates a second task',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec('CREATE TABLE fixture_tasks(id text PRIMARY KEY)');
  const key={owner:randomUUID(),resource:'meme_generation',operation:randomUUID()};
  await db.query('INSERT INTO resource_budgets VALUES ($1,$2,1)',[key.owner,key.resource]);
  const manager={transaction:(mode,run)=>{
    assert.equal(mode,'READ COMMITTED');
    return db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows}));
  }};
  const persist=async tx=>{await tx.query('INSERT INTO fixture_tasks VALUES ($1)',[key.operation]);return key.operation};
  await assert.rejects(admitResourceTask(manager,key,1,async tx=>{await persist(tx);throw Error('write failure')}),/write failure/);
  const counts=async()=> (await db.query('SELECT (SELECT count(*)::int FROM fixture_tasks) AS tasks,(SELECT count(*)::int FROM resource_events) AS events')).rows[0];
  assert.deepEqual(await counts(),{tasks:0,events:0});
  assert.deepEqual(await admitResourceTask(manager,key,1,persist),{created:true,task:key.operation});
  assert.deepEqual(await admitResourceTask(manager,key,1,assert.fail),{created:false});
  await assert.rejects(admitResourceTask(manager,{...key,operation:randomUUID()},1,assert.fail),{status:403});
  assert.deepEqual(await counts(),{tasks:1,events:1});
});
