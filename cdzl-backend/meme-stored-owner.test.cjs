const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {MemeService} = require('./src/meme/meme.service');

test('readOwnedFile resolves uploads and successful results only for their recorded owner', async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'meme-read-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const inputs=[{userId:'alice',fileName:'bob-source.png'},{userId:null,fileName:'legacy.png'}];
  const outputs=[{userId:'bob',fileName:'result.gif',status:'succeeded'},{userId:'alice',fileName:'failed.png',status:'failed'}];
  const repo=rows=>({findOne:async({where})=>rows.find(row=>Object.entries(where).every(([k,v])=>row[k]===v))});
  const service=new MemeService({},repo(inputs),repo(outputs),{});
  service.storageDir=dir;
  for(const row of [...inputs,...outputs])await fs.writeFile(join(dir,row.fileName),row.fileName);
  for(const owner of ['alice','bob'])for(const row of [...inputs,...outputs]){
    if(row.userId===owner && row.status!=='failed'){
      const result=await service.readOwnedFile(owner,row.fileName);
      assert.equal(result.buffer.toString(),row.fileName);
      assert.equal(result.contentType,row.fileName.endsWith('.gif')?'image/gif':'image/png');
    }else await assert.rejects(service.readOwnedFile(owner,row.fileName),{status:404});
  }
  await assert.rejects(service.readOwnedFile('', 'legacy.png'),{status:403});
});
