const {test}=require('node:test');
const assert=require('node:assert/strict');
const {AdminPermissionsController}=require('./src/permissions/admin-permissions.controller');
test('admin permission mutations use authenticated operator, never a client supplied grantor',async()=>{
 const calls=[];const audits=[];
 const svc={findOne:async()=>null,upsert:async(...args)=>{calls.push(['one',...args]);return {}},batchUpsertItems:async(...args)=>{calls.push(['batch',...args]);return []}};
 const audit={log:async data=>audits.push(data)};const c=new AdminPermissionsController(svc,audit);
 await c.upsert({userId:'target',serviceId:'service',level:'read',grantedBy:'spoofed'}, {user:{id:'real-admin'}});
 await c.batch({items:[{userId:'target',serviceId:'service',level:'write'}],grantedBy:'spoofed'}, {user:{id:'real-admin'}});
 assert.deepEqual(calls,[['one','target','service','read','real-admin'],['batch',[{userId:'target',serviceId:'service',level:'write'}],'real-admin']]);
 assert.equal(audits[0].details.actor,'real-admin');assert.equal(audits[1].details.actor,'real-admin');
});
