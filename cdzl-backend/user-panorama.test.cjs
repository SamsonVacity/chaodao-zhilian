// Temporary PostgreSQL engine only; the controller runs its real SQL against it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {AdminUsersController}=require('./src/users/admin-users.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

const sqlOf=file=>readFileSync(join(__dirname,file),'utf8');

test('user panorama aggregates account, grants, budget, usage, storage, pending work and audit',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(sqlOf('src/resources/ledger.sql'));
  await db.exec(sqlOf('src/resources/render-budget.sql'));
  await db.exec(sqlOf('src/resources/render-budget-spec.sql'));
  await db.exec(sqlOf('../cdzl-models/src/proxy/model-usage.sql'));
  await db.exec(`CREATE TABLE users (id uuid PRIMARY KEY, username varchar(50) NOT NULL,
    nickname varchar(100), email varchar(255), role varchar(50) NOT NULL,
    "isActive" boolean NOT NULL DEFAULT true, "createdAt" timestamptz DEFAULT now(),
    "lastLoginAt" timestamptz);
    CREATE TABLE service_permissions (id uuid PRIMARY KEY, "userId" uuid NOT NULL, "serviceId" uuid NOT NULL,
      level varchar(20) NOT NULL, "grantedBy" uuid, "updatedAt" timestamptz DEFAULT now());
    CREATE TABLE meme_assets (id uuid PRIMARY KEY, "userId" uuid NOT NULL, "sizeBytes" bigint DEFAULT 0);
    CREATE TABLE meme_generations (id uuid PRIMARY KEY, "userId" uuid NOT NULL, status text NOT NULL);`);

  const auditQueries=[];
  const controller=new AdminUsersController({},{findAll:async query=>{auditQueries.push(query);return {data:[{action:'login'}]}}},{},
    {query:async(sql,args)=>(await db.query(sql,args)).rows});

  const id=randomUUID(),peer=randomUUID(),service=randomUUID();
  await db.query(`INSERT INTO users(id,username,nickname,email,role,"isActive") VALUES($1,'alice','爱丽丝','a@example.com','user',true)`,[id]);
  await db.query(`INSERT INTO service_permissions(id,"userId","serviceId",level) VALUES($1,$2,$3,'write')`,[randomUUID(),id,service]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity,period) VALUES($1,'meme_generation',10,'daily'),($2,'meme_generation',5,'daily')`,[id,peer]);
  await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES($1,'meme_generation','gen-1','reserved',3,3)`,[id]);
  await db.query(`INSERT INTO meme_assets(id,"userId","sizeBytes") VALUES($1,$2,2048)`,[randomUUID(),id]);
  await db.query(`INSERT INTO meme_generations(id,"userId",status) VALUES($1,$2,'queued'),($3,$2,'processing')`,[randomUUID(),id,randomUUID()]);
  await db.query(`INSERT INTO resource_render_requests(owner_id,operation_id,project_id,episode,phase,spec,duration_seconds)
    VALUES($1,$2,'proj-1','EP01','acknowledged','9:16',60)`,[id,randomUUID()]);
  await db.query(`INSERT INTO resource_model_usage(event_id,owner_id,model,kind,success,unit,quantity,source,rated_cost)
    VALUES($1,$2,'m','chat',true,'tokens',120,'reported',0.5)`,[randomUUID(),id]);

  const panorama=await controller.panorama(id);
  assert.equal(panorama.account.username,'alice');
  assert.equal(panorama.account.isActive,true);
  assert.deepEqual(panorama.permissions.map(p=>[p.serviceId,p.level]),[[service,'write']]);

  const mine=panorama.budgets.find(row=>row.resource==='meme_generation');
  assert.deepEqual([mine.capacity,mine.reserved,mine.remaining],['10','3','7']);
  assert.equal(panorama.budgets.some(row=>row.capacity==='5'),false,'别人的额度不能混进来');

  assert.deepEqual([panorama.storage.assets,panorama.storage.bytes],[1,'2048']);
  assert.equal(panorama.modelUsage.available,true);
  assert.deepEqual(panorama.modelUsage.rows.map(r=>[r.kind,r.unit,r.quantity]),[['chat','tokens','120']]);
  assert.equal(Number(panorama.modelUsage.rows[0].ratedCost),0.5);
  assert.deepEqual(panorama.pending.memeTasks.map(r=>[r.status,r.n]).sort(),[['processing',1],['queued',1]]);
  assert.deepEqual(panorama.pending.renders.map(r=>[r.episode,r.phase,r.spec,r.duration_seconds]),
    [['EP01','acknowledged','9:16',60]]);
  assert.deepEqual(panorama.audit,[{action:'login'}]);
  assert.deepEqual(auditQueries,[{userId:id,page:1,limit:10}]);

  await assert.rejects(controller.panorama(randomUUID()),/用户不存在/);
  await assert.rejects(controller.panorama('not-a-uuid'),/不是合法 UUID/);

  // 网关用量表不存在时如实降级，不把整个档案打挂
  await db.exec('DROP TABLE resource_model_usage');
  const degraded=await controller.panorama(id);
  assert.equal(degraded.modelUsage.available,false);
  assert.deepEqual(degraded.modelUsage.rows,[]);
  assert.equal(degraded.account.username,'alice');
});
