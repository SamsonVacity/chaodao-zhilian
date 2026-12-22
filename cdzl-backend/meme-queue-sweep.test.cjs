const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');

function repo(rows, updates) {
  return {
    find:async opts=>{
      const where=Array.isArray(opts.where)?opts.where:[opts.where];
      const matched=rows.filter(row=>where.every(criterion=>
        Object.entries(criterion).every(([key,value])=>row[key]===value)));
      matched.sort((a,b)=>String(a.updatedAt||a.createdAt||'').localeCompare(String(b.updatedAt||b.createdAt||'')));
      return matched.slice(0,opts.take);
    },
    update:async (where,patch)=>{
      updates.push([where,patch]);
      const target=rows.find(row=>Object.entries(where).every(([key,value])=>row[key]===value));
      if(!target)return {affected:0};
      Object.assign(target,patch);
      return {affected:1};
    },
    save:async row=>row,
  };
}

test('queue sweep imports tasks from other workers and recovers an abandoned lease',async()=>{
  const updates=[];
  const now=Date.now();
  const rows=[
    {id:'mine',userId:'alice',status:'queued',createdAt:new Date(now)},
    {id:'other',userId:'bob',status:'queued',createdAt:new Date(now+1)},
    {id:'fresh',userId:'alice',status:'processing',updatedAt:new Date(now)},
    {id:'stale',userId:'carol',status:'processing',updatedAt:new Date(now-3600000)},
    {id:'nobody',userId:' ',status:'queued',createdAt:new Date(now+2)},
  ];
  const service=new MemeService({},{},repo(rows,updates),{});
  service.logger={warn(){},error(){}};
  let pumped=0;
  service.pump=()=>{pumped++};

  // 'mine' is dispatched here: gone from the local queue, still queued in the DB
  // until the atomic claim lands. The sweep must not hand it out a second time.
  service.queueTask('mine','alice');
  assert.deepEqual(service.nextTask(()=>true),{id:'mine',owner:'alice'});
  service.activeIds.add('mine');

  await service.sweepQueue();
  assert.deepEqual(service.queue,['stale','other']);
  assert.deepEqual(updates.map(([where])=>where),[{id:'stale',status:'processing'}]);
  assert.equal(updates[0][1].status,'queued');
  assert.equal(rows.find(r=>r.id==='stale').status,'queued');
  assert.equal(rows.find(r=>r.id==='fresh').status,'processing');
  assert.equal(pumped,1);

  // A second sweep must not duplicate or re-lease anything already queued.
  await service.sweepQueue();
  assert.deepEqual(service.queue,['stale','other']);
  assert.equal(updates.length,1);
  assert.equal(pumped,2);
});

test('module lifecycle starts and stops the queue sweep timer',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'meme-sweep-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const service=new MemeService({},{},{find:async()=>[],save:async()=>{},update:async()=>({affected:0})},{});
  service.storageDir=dir;
  service.logger={warn(){},error(){}};
  await service.onModuleInit();
  assert.ok(service.sweepTimer,'sweep timer must start with the module');
  service.onModuleDestroy();
  assert.equal(service.sweepTimer,undefined);
  await service.onModuleInit();
  assert.ok(service.sweepTimer,'re-initialising must not leak a previous timer');
  service.onModuleDestroy();
});
