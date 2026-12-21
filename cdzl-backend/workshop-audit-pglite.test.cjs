// Temporary PostgreSQL engine only. Fixture repositories translate the application's
// projections into SQL. No production connection, migrations or audit hash chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
require('reflect-metadata');
const {Module}=require('@nestjs/common');
const {NestFactory,APP_GUARD,APP_INTERCEPTOR}=require('@nestjs/core');
const {RolesGuard}=require('./src/common/guards/roles.guard');
const {AuditService}=require('./src/audit/audit.service');
const {AuditController}=require('./src/audit/audit.controller');
const {AuditInterceptor}=require('./src/audit/audit.interceptor');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {WorkshopAdminController}=require('./src/permissions/workshop-self.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

test('isolated PostgreSQL: HTTP grant changes persist and reappear only for the target account', {skip:!prefix,timeout:20000},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE grants_fixture (owner_id uuid, service_id uuid, grade text, PRIMARY KEY(owner_id,service_id));
    CREATE TABLE audit_fixture (seq serial PRIMARY KEY, entry jsonb NOT NULL)`);
  const [actor,target,peer,drama,meme]=Array.from({length:5},()=>randomUUID());
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama;
  process.env.MEME_PERMISSION_SERVICE_ID=meme;
  const grants=new PermissionsService({
    create:row=>row,
    async findOne({where}){
      const r=await db.query('SELECT owner_id AS "userId",service_id AS "serviceId",grade AS level FROM grants_fixture WHERE owner_id=$1 AND service_id=$2',[where.userId,where.serviceId]);
      return r.rows[0]??null;
    },
    async save(row){
      await db.query('INSERT INTO grants_fixture VALUES ($1,$2,$3) ON CONFLICT(owner_id,service_id) DO UPDATE SET grade=EXCLUDED.grade',[row.userId,row.serviceId,row.level]);
      return row;
    },
    async delete(where){await db.query('DELETE FROM grants_fixture WHERE owner_id=$1 AND service_id=$2',[where.userId,where.serviceId]);},
  });
  let pending;
  const audit=new AuditService({
    create:row=>row,
    async save(row){
      const entry={...row,id:randomUUID(),createdAt:new Date().toISOString()};
      await db.query('INSERT INTO audit_fixture(entry) VALUES ($1::jsonb)',[JSON.stringify(entry)]);
      if(row.resource==='permission')pending?.resolve();
      return entry;
    },
    async find({where,take}){
      const sql=`SELECT entry FROM audit_fixture WHERE entry->>'resource'=$1 AND entry->>'resourceId'=$2
        AND entry->>'targetName'=ANY($3::text[]) AND entry->>'action'=ANY($4::text[]) ORDER BY seq DESC LIMIT $5`;
      const result=await db.query(sql,[where.resource,where.resourceId,where.targetName.value,where.action.value,take]);
      return result.rows.map(row=>row.entry);
    },
  },{options:{type:'fixture'}},new Proxy({},{get:()=>()=>{}}));
  class Fixture {}
  Module({controllers:[AuditController,WorkshopAdminController],providers:[{provide:PermissionsService,useValue:grants},
    {provide:AuditService,useValue:audit},{provide:APP_GUARD,useClass:RolesGuard},{provide:APP_INTERCEPTOR,useClass:AuditInterceptor}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.setGlobalPrefix('api/v1');
  app.use((req,res,next)=>{req.user={id:actor,username:'fixture-admin',role:'admin'};next()});
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/api/v1/admin/';
  for(const level of ['write','read',null]){
    pending=Promise.withResolvers();
    const response=await fetch(base+'workshop-access/'+target+'/drama',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({level})});
    assert.equal(response.status,200);
    assert.equal((await response.json())[0].level,level);
    await pending.promise;
  }
  async function history(id){
    const response=await fetch(base+'audit/workshops/'+id);
    assert.equal(response.status,200);
    return response.json();
  }
  assert.deepEqual(await history(peer),[]);
  const rows=await history(target);
  assert.deepEqual(rows.map(r=>[r.action,r.before.level,r.after.level]),[['revoke','read',null],['update','write','read'],['create',null,'write']]);
  for(const row of rows){
    assert.equal(row.actorId,actor);assert.equal(row.targetUserId,target);
    assert.equal(row.app,'drama');assert.equal(row.outcome,'write_completed');
  }
});
