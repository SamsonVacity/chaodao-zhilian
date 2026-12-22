const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');
test('pump rotates accounts, preserves per-account order and ignores duplicate queued IDs',async()=>{
  const service=new MemeService({},{},{},{});
  service.maxConcurrent=1;
  const seen=[];
  service.runGeneration=async id=>{seen.push(id)};
  for(const id of ['a1','a2','a3','b1','b2','c1','b1']) service.queueTask(id,id[0]);
  await service.pump();
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(seen,['a1','b1','c1','a2','b2','a3']);
  assert.equal(service.queueOwners.size,0);
  assert.equal(service.waitingOwners.length,0);
});
test('a newly waiting account gets the next free slot after a busy account',()=>{
  const service=new MemeService({},{},{},{});
  const pick=()=>service.nextTask(()=>true)?.id;
  service.queueTask('first','alice');service.queueTask('second','alice');
  assert.equal(pick(),'first');
  service.queueTask('third','bob');
  assert.equal(pick(),'third');
  assert.equal(pick(),'second');
});
