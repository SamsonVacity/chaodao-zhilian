const {test}=require('node:test');
const assert=require('node:assert/strict');
const {workshopSummary}=require('./src/permissions/workshop-access.guard');
const {PermissionsService}=require('./src/permissions/permissions.service');
test('personal workshop summary distinguishes missing bindings, read access and revoked access',async()=>{
  const drama='10000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama.toUpperCase();
  delete process.env.MEME_PERMISSION_SERVICE_ID;
  let level='read';
  const svc=new PermissionsService({findOne:async({where})=>{
    assert.equal(where.userId,'alice');assert.equal(where.serviceId,drama);
    return level?{...where,level}:null;
  }});
  await assert.rejects(workshopSummary(svc,''),{status:401});
  assert.deepEqual(await workshopSummary(svc,'alice'),[
    {app:'drama',configured:true,level:'read',canRead:true,canWrite:false},
    {app:'meme',configured:false,level:null,canRead:false,canWrite:false},
  ]);
  level='write';assert.equal((await workshopSummary(svc,'alice'))[0].canWrite,true);
  level=null;assert.equal((await workshopSummary(svc,'alice'))[0].canRead,false);
  process.env.MEME_PERMISSION_SERVICE_ID=drama;
  assert.ok((await workshopSummary(svc,'alice')).every(item=>!item.configured&&!item.canRead));
});
