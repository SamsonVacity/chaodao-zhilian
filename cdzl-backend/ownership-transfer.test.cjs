// Temporary PostgreSQL engine only. The controller runs its real SQL against it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {AdminUsersController}=require('./src/users/admin-users.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

function harness(db) {
  const audits=[];
  const controller=new AdminUsersController({},{log:async row=>{audits.push(row);return{};}},{},
    {transaction:async(_level,run)=>run({query:async(sql,args)=>(await db.query(sql,args)).rows})});
  return {controller,audits};
}

test('ownership transfer moves personal resources and keeps history with the source',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/resources/budget-admin.sql'),'utf8'));
  await db.exec(`
    CREATE TABLE users (id uuid PRIMARY KEY, username varchar(50) NOT NULL, "isActive" boolean NOT NULL DEFAULT true);
    CREATE TABLE meme_assets (id uuid PRIMARY KEY, "userId" uuid NOT NULL);
    CREATE TABLE meme_generations (id uuid PRIMARY KEY, "userId" uuid NOT NULL);
    CREATE TABLE service_permissions (id uuid PRIMARY KEY, "userId" uuid NOT NULL, "serviceId" uuid NOT NULL,
      UNIQUE("userId","serviceId"));
    CREATE TABLE resource_render_requests (owner_id uuid NOT NULL, operation_id text NOT NULL,
      project_id text NOT NULL, episode text NOT NULL, PRIMARY KEY(owner_id,operation_id));`);
  const {controller,audits}=harness(db);

  const source=randomUUID(),target=randomUUID(),actor=randomUUID(),shared=randomUUID(),solo=randomUUID();
  await db.query(`INSERT INTO users(id,username) VALUES($1,'alice'),($2,'bob')`,[source,target]);
  const asset=randomUUID(),generation=randomUUID(),renderOp='render-op-1';
  await db.query(`INSERT INTO meme_assets(id,"userId") VALUES($1,$2)`,[asset,source]);
  await db.query(`INSERT INTO meme_generations(id,"userId") VALUES($1,$2)`,[generation,source]);
  await db.query(`INSERT INTO service_permissions(id,"userId","serviceId") VALUES($1,$2,$3),($4,$2,$5)`,
    [randomUUID(),source,shared,randomUUID(),solo]);
  await db.query(`INSERT INTO service_permissions(id,"userId","serviceId") VALUES($1,$2,$3)`,
    [randomUUID(),target,shared]);
  await db.query(`INSERT INTO resource_render_requests(owner_id,operation_id,project_id,episode)
    VALUES($1,$2,'proj-1','EP01')`,[source,renderOp]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity,period)
    VALUES($1,'meme_generation',40,'daily'),($2,'meme_generation',10,'daily'),($1,'storage_bytes',999,'lifetime')`,
    [source,target]);
  // 来源账号的历史账本：移交后必须仍然挂在原账号上且外键成立
  await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES($1,'meme_generation','gen-1','settled',5,-5)`,[source]);

  const receipt=await controller.transferOwnership(source,
    {targetId:target,reason:'离职交接'},{user:{id:actor}});
  assert.deepEqual(receipt.transferred,
    {memeAssets:1,memeGenerations:1,permissions:1,permissionsMerged:1,renderRequests:1,budgets:2});
  assert.equal(receipt.reason,'离职交接');

  // 个人资产与生成记录换了主人
  assert.equal((await db.query(`SELECT "userId" FROM meme_assets WHERE id=$1`,[asset])).rows[0].userId,target);
  assert.equal((await db.query(`SELECT "userId" FROM meme_generations WHERE id=$1`,[generation])).rows[0].userId,target);
  // 待核对渲染跟过去
  assert.equal((await db.query(`SELECT owner_id FROM resource_render_requests WHERE operation_id=$1`,
    [renderOp])).rows[0].owner_id,target);
  // 应用授权：目标没有的服务转移，目标已有的保留目标的
  const permissions=(await db.query(`SELECT "userId","serviceId" FROM service_permissions ORDER BY "serviceId"`)).rows;
  assert.equal(permissions.length,2);
  assert.equal(permissions.every(row=>row.userId===target),true);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM service_permissions WHERE "userId"=$1`,
    [source])).rows[0].n,0,'离职账号不应残留应用授权');
  // 额度：目标取两者之和，来源清零但行仍在（历史事件的外键依赖它）
  const budgetOf=async(owner,resource)=>Number((await db.query(
    `SELECT capacity FROM resource_budgets WHERE owner_id=$1 AND resource=$2`,[owner,resource])).rows[0]?.capacity);
  assert.equal(await budgetOf(target,'meme_generation'),50,'目标取两者之和');
  assert.equal(await budgetOf(source,'meme_generation'),0);
  assert.equal((await db.query(`SELECT capacity FROM resource_budgets WHERE owner_id=$1 AND resource='storage_bytes'`,
    [source])).rows[0].capacity,0);
  // 历史账本留在来源账号，没有被搬走
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM resource_events WHERE owner_id=$1`,
    [source])).rows[0].n,1);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM resource_events WHERE owner_id=$1`,
    [target])).rows[0].n,0);

  assert.equal(audits.length,1);
  assert.equal(audits[0].action,'transferOwnership');
  assert.equal(audits[0].resource,'user');
  assert.equal(audits[0].severity,'critical');
  assert.match(audits[0].targetName,/alice → bob/);
  assert.deepEqual(audits[0].details.moved,receipt.transferred);
  assert.equal(audits[0].details.actor,actor);

  // 参数与状态校验
  await assert.rejects(controller.transferOwnership(source,{targetId:source,reason:'x'},{}),/同一个账号/);
  await assert.rejects(controller.transferOwnership(source,{targetId:target},{}),/移交原因/);
  await assert.rejects(controller.transferOwnership(randomUUID(),{targetId:target,reason:'x'},{}),/来源账号不存在/);
  await assert.rejects(controller.transferOwnership(source,{targetId:randomUUID(),reason:'x'},{}),/目标账号不存在/);
  await db.query(`UPDATE users SET "isActive"=false WHERE id=$1`,[target]);
  await assert.rejects(controller.transferOwnership(source,{targetId:target,reason:'x'},{}),/已停用/);
  assert.equal(audits.length,1,'被拒绝的请求不能写审计');
});
