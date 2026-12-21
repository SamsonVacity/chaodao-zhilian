const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');

test('startup restores only identified jobs without rewriting unassigned history',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'meme-init-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const legacy=[{id:'legacy',userId:null,status:'processing'},{id:'blank',userId:'  ',status:'queued'},{id:'',userId:'bob',status:'processing'}];
  const before=structuredClone(legacy);
  const saved=[];
  let pumps=0;
  const rows=[...legacy];
  const service=new MemeService({}, {}, {find:async()=>rows,save:async row=>saved.push({...row})}, {});
  service.storageDir=dir;
  service.logger={warn(){}};
  service.pump=()=>{pumps++};
  await service.onModuleInit();
  assert.equal(pumps,0);
  assert.deepEqual(saved,[]);
  rows.push({id:'a',userId:'alice',status:'processing'},{id:'b',userId:'bob',status:'queued'});
  await service.onModuleInit();
  assert.deepEqual(legacy,before);
  assert.deepEqual(service.queue,['a','b']);
  assert.equal(pumps,1);
  assert.deepEqual(saved,[{id:'a',userId:'alice',status:'queued'},{id:'b',userId:'bob',status:'queued'}]);
});
