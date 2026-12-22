// Temporary PostgreSQL engine only; the controller runs its real SQL against it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {ResourceAdminController}=require('./src/resources/resource-admin.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

test('platform overview aggregates every account budget, usage and storage',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'../cdzl-models/src/proxy/model-usage.sql'),'utf8'));
  await db.exec(`CREATE TABLE users (id uuid PRIMARY KEY, username varchar(50) NOT NULL,
    "isActive" boolean NOT NULL DEFAULT true, "deletedAt" timestamptz);
    CREATE TABLE meme_assets (id uuid PRIMARY KEY, "userId" uuid NOT NULL, "sizeBytes" bigint DEFAULT 0);
    CREATE TABLE meme_generations (id uuid PRIMARY KEY, "userId" uuid NOT NULL, status text NOT NULL);`);

  const alice=randomUUID(),bob=randomUUID();
  await db.query(`INSERT INTO users(id,username,"isActive") VALUES($1,'alice',true),($2,'bob',false)`,[alice,bob]);
  await db.query(`UPDATE users SET "deletedAt"=now() WHERE id=$1`,[bob]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity,period)
    VALUES($1,'meme_generation',10,'daily'),($2,'storage_bytes',999,'lifetime')`,[alice,bob]);
  await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES($1,'meme_generation','gen-1','reserved',3,3),($1,'meme_generation','gen-1','settled',3,-3)`,[alice]);
  await db.query(`INSERT INTO meme_assets(id,"userId","sizeBytes") VALUES($1,$2,1000),($3,$2,2000)`,[randomUUID(),alice,randomUUID()]);
  await db.query(`INSERT INTO meme_generations(id,"userId",status) VALUES($1,$2,'queued'),($3,$2,'processing')`,[randomUUID(),alice,randomUUID()]);
  await db.query(`INSERT INTO resource_model_usage(event_id,owner_id,model,kind,success,unit,quantity,source)
    VALUES($1,$2,'m','chat',true,'tokens',100,'reported')`,[randomUUID(),alice]);

  const controller=new ResourceAdminController({query:async(sql,args)=>(await db.query(sql,args)).rows});
  const overview=await controller.overview({user:{id:randomUUID(),role:'admin'}});

  assert.deepEqual([overview.accounts.total,overview.accounts.active,overview.accounts.closed],[2,1,1]);
  assert.deepEqual(overview.budgets.map(r=>[r.resource,r.period,r.accounts,r.capacity]),[
    ['meme_generation','daily',1,'10'],['storage_bytes','lifetime',1,'999']]);
  // 用量按累计结算统计，跨周期口径一致
  assert.deepEqual(overview.settled.map(r=>[r.resource,r.accounts,r.units]),[['meme_generation',1,'3']]);
  assert.deepEqual([overview.storage.assets,overview.storage.bytes,overview.storage.owners],[2,'3000',1]);
  assert.deepEqual(overview.queue.map(r=>[r.status,r.n]),[['processing',1],['queued',1]]);
  assert.equal(overview.modelUsage.available,true);
  assert.deepEqual([overview.modelUsage.events,overview.modelUsage.quantity],[1,'100']);

  // 网关用量表不存在时如实降级
  await db.exec('DROP TABLE resource_model_usage');
  const degraded=await controller.overview({user:{id:randomUUID(),role:'admin'}});
  assert.equal(degraded.modelUsage.available,false);
  assert.equal(degraded.modelUsage.quantity,'0');
  assert.equal(degraded.accounts.total,2);
});
