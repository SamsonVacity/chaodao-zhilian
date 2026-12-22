const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');

test('invalid responses never publish; a restored task cannot overwrite an existing result',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'meme-output-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const old=join(dir,'job.gif');
  await fs.writeFile(old,'original');
  let result,row;
  const service=new MemeService({}, {findOne:async()=>null}, {
    findOne:async({where})=>Object.entries(where).every(([k,v])=>row[k]===v)?row:null,
    save:async item=>item,
    update:async (where,patch)=>{const ok=!!row&&Object.entries(where).every(([k,v])=>row[k]===v);
      if(ok)Object.assign(row,patch);return {affected:ok?1:0}},
  },{generate:async()=> 'fixture',fetchImage:async()=>result});
  service.storageDir=dir;
  service.logger={warn(){}};
  service.resultFileName=(id,ext)=>`result-${id}.${ext}`;
  const run=async output=>{
    result=output;row={id:'job',userId:'alice',status:'queued'};
    await service.runGeneration('job');
  };
  for(const output of [{contentType:'text/html',buffer:Buffer.from('error')},{contentType:'image/png',buffer:Buffer.alloc(0)}]){
    await run(output);
    assert.equal(row.status,'failed');
    assert.deepEqual(await fs.readdir(dir),['job.gif']);
  }
  const bytes=Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64');
  await run({contentType:'IMAGE/GIF; charset=binary',buffer:bytes});
  assert.equal(row.status,'succeeded');
  assert.equal(row.mimeType,'image/gif');
  assert.equal(row.fileName,'result-job.gif');
  assert.equal(await fs.readFile(old,'utf8'),'original');
  assert.deepEqual((await service.readOwnedFile('alice',row.fileName)).buffer,bytes);
  await assert.rejects(service.readOwnedFile('bob',row.fileName),{status:404});
});
