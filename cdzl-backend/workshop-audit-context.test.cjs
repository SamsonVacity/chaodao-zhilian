const {test}=require('node:test');
const assert=require('node:assert/strict');
const {AuditService}=require('./src/audit/audit.service');
const {auditAls}=require('./src/audit/audit-context');
const {WorkshopAdminController}=require('./src/permissions/workshop-self.controller');
const {PermissionsService}=require('./src/permissions/permissions.service');
test('grant changes carry the stored prior level and actual write outcome into audit persistence',async()=>{
  const saved=[];
  const audit=new AuditService({create:x=>x,save:async x=>{saved.push(x);return x}}, {options:{type:'fixture'}},{});
  audit.logger={warn(){}};
  let grant=null;
  const repo={findOne:async()=>grant?{...grant}:null,create:x=>x,save:async row=>{grant=row;return row},delete:async()=>{grant=null}};
  const controller=new WorkshopAdminController(new PermissionsService(repo));
  controller.audit={log(){},warn(){}};
  process.env.DRAMA_PERMISSION_SERVICE_ID='10000000-1234-4000-8000-123456789abc';
  delete process.env.MEME_PERMISSION_SERVICE_ID;
  const req={user:{id:'operator',role:'admin'},method:'PUT',headers:{},originalUrl:'/api/v1/admin/workshop-access/target/drama',ip:'127.0.0.1',socket:{}};
  for(const [action,previous,level,failed] of [['create',null,'read'],['update','read','write'],['revoke','write',null],['create',null,'admin',true]]){
    const ctx={requestId:'fixture',startAt:Date.now(),meta:{}};
    if(failed) repo.save=async()=>{throw Error('fixture failure')};
    const change=auditAls.run(ctx,()=>controller.setAccess('target','drama',{level},req));
    if(failed)await assert.rejects(change,/fixture failure/);else await change;
    assert.equal(ctx.hasBusinessLog,true);
    await audit.persistFromRequest(req,{statusCode:failed?500:200},ctx);
    const row=saved.at(-1);
    assert.equal(row.userId,'operator');assert.equal(row.resourceId,'target');
    assert.equal(row.action,action);assert.equal(row.status,failed?'failure':'success');
    assert.equal(row.before.level,previous);assert.deepEqual(row.after,failed?null:{level});
    assert.equal(row.details.requestedLevel,level);
    assert.equal(row.details.outcome,failed?'write_error':'write_completed');
  }
  assert.equal(saved.length,4);
});

test('failed grant snapshot prevents mutation and records an unknown prior state, not an empty grant',async()=>{
  process.env.DRAMA_PERMISSION_SERVICE_ID='10000000-1234-4000-8000-123456789abc';
  delete process.env.MEME_PERMISSION_SERVICE_ID;
  const controller=new WorkshopAdminController({storedLevel:async()=>{throw Error('synthetic repository diagnostic')},upsert:assert.fail,revoke:assert.fail});
  for(const level of ['write',null]){
    const ctx={requestId:'fixture',startAt:Date.now(),meta:{}};
    await assert.rejects(auditAls.run(ctx,()=>controller.setAccess('target','drama',{level},{user:{id:'operator'}})),{status:503});
    assert.equal(ctx.hasBusinessLog,true);
    assert.equal(ctx.meta.details.outcome,'snapshot_error');
    assert.equal(ctx.meta.details.requestedLevel,level);
    assert.equal(ctx.meta.userId,'operator');
    assert.equal(ctx.meta.resourceId,'target');
    assert.equal(ctx.meta.before,null);
    assert.equal(ctx.meta.after,null);
    assert.doesNotMatch(JSON.stringify(ctx.meta),/repository diagnostic/);
  }
});
