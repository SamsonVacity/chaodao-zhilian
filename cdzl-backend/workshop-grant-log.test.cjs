const {test}=require('node:test');
const assert=require('node:assert/strict');
const {WorkshopAdminController}=require('./src/permissions/workshop-self.controller');
test('grant and revoke logs distinguish saved changes from failed writes without recording request contents',async()=>{
  const id='10000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=id;
  process.env.MEME_PERMISSION_SERVICE_ID='20000000-1234-4000-8000-123456789abc';
  const events=[];
  const svc={upsert:async()=>{},revoke:async()=>{},getUserPermissionForService:async()=>{throw Error('summary unavailable')}};
  const c=new WorkshopAdminController(svc);
  c.audit={log:e=>events.push(e),warn:e=>events.push(e)};
  const update=level=>c.setAccess('target','drama',{level},{user:{id:'operator'},headers:{fixture:'not logged'}});
  await assert.rejects(update('read'),/summary unavailable/);
  await assert.rejects(update(null),/summary unavailable/);
  svc.upsert=async()=>{throw Error('synthetic error')};
  await assert.rejects(update('write'),/synthetic error/);
  await assert.rejects(update('bad'),{status:400});
  const common={actor:'operator',userId:'target',app:'drama',serviceId:id};
  assert.deepEqual(events,[
    {...common,action:'workshop.grant',level:'read',outcome:'write_completed'},
    {...common,action:'workshop.revoke',level:null,outcome:'write_completed'},
    {...common,action:'workshop.grant',level:'write',outcome:'write_error'},
  ]);
});
