const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const jwt=require('jsonwebtoken');
const {Module}=require('@nestjs/common');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {DataSource}=require('typeorm');
const {JwtAuthGuard}=require('./src/common/guards/jwt-auth.guard');
const {ModelBudgetController}=require('./src/proxy/model-budget.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

test('model budget HTTP API enforces auth, roles, revision conflicts and keeps an audit trail',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-budget.sql'),'utf8'));
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-usage.sql'),'utf8'));
  const owner=randomUUID(),other=randomUUID(),actor=randomUUID();
  await db.query(`INSERT INTO resource_model_usage(event_id,owner_id,model,kind,success,unit,quantity,source)
    VALUES($1,$2,'m','chat',true,'tokens',60,'reported')`,[randomUUID(),owner]);
  const ds={query:async(sql,args)=>(await db.query(sql,args)).rows,
    transaction:(_,run)=>db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows}))};

  const secret=randomBytes(32).toString('hex');
  process.env.JWT_SECRET=secret;
  t.after(()=>{delete process.env.JWT_SECRET});
  class Fixture {}
  Module({controllers:[ModelBudgetController],
    providers:[{provide:DataSource,useValue:ds},{provide:APP_GUARD,useClass:JwtAuthGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/api/v1/models/budgets';
  const token=(sub,role)=>jwt.sign({sub,role},secret,{expiresIn:'5m'});
  const get=async(path,tok)=>{
    const r=await fetch(base+path,{headers:tok?{Authorization:`Bearer ${tok}`}:{}})
    return {status:r.status,body:await r.json()}
  };
  const put=async(path,tok,body)=>{
    const r=await fetch(base+path,{method:'PUT',headers:{Authorization:`Bearer ${tok}`,'Content-Type':'application/json'},
      body:JSON.stringify(body)})
    return {status:r.status,body:await r.json()}
  };

  assert.equal((await get('/me')).status,401);
  const mine=await get('/me',token(owner,'user'));
  assert.equal(mine.status,200);
  assert.deepEqual([mine.body.owner,mine.body.available,mine.body.budget],[owner,true,null]);
  // A plain user cannot read or write someone else's budget.
  assert.equal((await get('/'+other,token(owner,'user'))).status,401);
  assert.equal((await put('/'+other,token(owner,'user'),{})).status,401);
  // Body validation happens before any write.
  assert.equal((await put('/'+owner,token(actor,'admin'),{period:'weekly',tokenCapacity:'1',
    imageCapacity:null,revision:'0',reason:'x'})).status,400);
  assert.equal((await put('/'+owner,token(actor,'admin'),{period:'daily',tokenCapacity:'1',
    imageCapacity:null,revision:'0'})).status,400);

  const created=await put('/'+owner,token(actor,'admin'),
    {period:'daily',tokenCapacity:'100',imageCapacity:null,revision:'0',reason:'首次配置'});
  assert.equal(created.status,200);
  assert.deepEqual([created.body.changed,created.body.revision],[true,'1']);

  const after=await get('/'+owner,token(actor,'admin'));
  assert.equal(after.status,200);
  assert.deepEqual(after.body.budget,{period:'daily',tokenCapacity:'100',imageCapacity:null,
    revision:'1',updatedBy:actor,updatedAt:after.body.budget.updatedAt});
  assert.deepEqual(after.body.units.map(u=>[u.unit,u.used,u.capacity,u.remaining]),
    [['tokens','60','100','40'],['images','0',null,null]]);

  // Stale revision is rejected without touching the row.
  const stale=await put('/'+owner,token(actor,'admin'),
    {period:'monthly',tokenCapacity:'5',imageCapacity:null,revision:'0',reason:'过期版本'});
  assert.equal(stale.status,409);
  assert.equal((await get('/'+owner,token(actor,'admin'))).body.budget.revision,'1');
  // Re-submitting identical values is a no-op, not a new audit entry.
  const noop=await put('/'+owner,token(actor,'admin'),
    {period:'daily',tokenCapacity:'100',imageCapacity:null,revision:'1',reason:'重复提交'});
  assert.deepEqual([noop.status,noop.body.changed],[200,false]);
  const changed=await put('/'+owner,token(actor,'admin'),
    {period:'monthly',tokenCapacity:'5',imageCapacity:'7',revision:'1',reason:'改为月度'});
  assert.deepEqual([changed.status,changed.body.changed,changed.body.revision],[200,true,'2']);
  assert.deepEqual(changed.body.units.map(u=>[u.unit,u.capacity,u.remaining]),
    [['tokens','5','0'],['images','7','7']]);

  const rows=await db.query(`SELECT revision::text AS revision, actor_id, previous_period, period, reason
    FROM resource_model_budget_changes WHERE owner_id=$1 ORDER BY revision`,[owner]);
  assert.deepEqual(rows.rows.map(r=>[r.revision,r.actor_id,r.previous_period,r.period,r.reason]),[
    ['1',actor,null,'daily','首次配置'],['2',actor,'daily','monthly','改为月度']]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_model_budget_changes')).rows[0].n,2);
});
