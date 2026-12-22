const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {Module}=require('@nestjs/common');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {DataSource}=require('typeorm');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {ResourceAdminController}=require('./src/resources/resource-admin.controller');
const prefix=process.env.CDZL_PG_FIXTURE;
test('administrator budget changes require current revision and commit with audit',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','budget-admin','budget-admin'])await db.exec(readFileSync(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  const actor=randomUUID(),owner=randomUUID();
  const ds={transaction:(_,run)=>db.transaction(tx=>run({
    getRepository:()=>({existsBy:async w=>w.id===owner,findOne:async opts=>opts.where.id===owner?{id:owner}:null}),
    query:async(sql,args)=>(await tx.query(sql,args)).rows,
  }))};
  class Fixture{}
  Module({controllers:[ResourceAdminController],providers:[{provide:DataSource,useValue:ds},{provide:APP_GUARD,useClass:RolesGuard}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});t.after(()=>app.close());
  let role='user';app.use((req,res,next)=>{req.user={id:actor,role};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/admin/resource-budgets/'+owner;
  const write=async(status,revision,capacity,extra={},key='storage_bytes')=>{
    const r=await fetch(url+'/'+key,{method:'PUT',headers:{'content-type':'application/json'},
      body:JSON.stringify({capacity,revision,reason:'fixture',...extra})});
    assert.equal(r.status,status);return r.json();
  };
  await write(403,'0','10');assert.equal((await fetch(url)).status,403);
  role='admin';await write(400,'0','10',{actorId:owner});await write(400,'0','-1');
  assert.equal((await write(200,'0','9007199254740997')).revision,'1');
  await write(409,'0','0');assert.equal((await write(200,'1','9007199254740997')).changed,false);
  await write(200,'1','0');
  await db.exec(`ALTER TABLE resource_budget_changes ADD CONSTRAINT fixture_reject CHECK (revision < 3)`);
  await write(500,'2','15');
  const {budgets,changes}=await (await fetch(url)).json();
  assert.deepEqual(budgets,[{resource:'storage_bytes',capacity:'0',revision:'2',period:'lifetime'}]);
  assert.equal(changes.length,2);assert.equal(changes[0].actorId,actor);
  assert.equal(changes[0].previousCapacity,'9007199254740997');assert.equal(changes[1].previousCapacity,null);
  await write(400,'2','1',{period:'daily'});
  await write(400,'0','5',{period:'weekly'},'drama_video');
  await write(200,'0','5',{period:'daily'},'drama_video');
  const changed=await write(200,'1','5',{period:'monthly'},'drama_video');
  assert.equal(changed.revision,'2');assert.equal(changed.changed,true);
  assert.equal((await write(200,'2','5',{},'drama_video')).period,'monthly');
  const [recent]=(await (await fetch(url)).json()).changes;
  assert.equal(recent.previousPeriod,'daily');assert.equal(recent.period,'monthly');
});
