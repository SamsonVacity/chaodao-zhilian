const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {MemeService} = require('./src/meme/meme.service');

test('uploads retain exact owners and real byte counts without embedding account IDs in names',async t=>{
  const dir = await fs.mkdtemp(join(tmpdir(),'meme-owner-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  const saved = [];
  const service = new MemeService({}, {create:row=>row,save:async row=>{
    saved.push(row); return {...row,id:String(saved.length)};
  }},{},{});
  service.storageDir=dir;
  const file={originalname:'shared.png',mimetype:'image/png',size:1,buffer:Buffer.from('fixture')};
  for(const owner of [undefined,null,'','  ']) await assert.rejects(service.uploadAsset(owner,file),{status:403});
  await assert.rejects(service.uploadAsset('alice',{...file,buffer:Buffer.alloc(0)}),{status:400});
  await assert.rejects(service.uploadAsset('alice',{...file,buffer:Buffer.alloc(10485761)}),{status:400});
  assert.deepEqual(await fs.readdir(dir),[]);
  assert.equal(saved.length,0);
  const owners=['fixture-alice','fixture-bob'];
  const uploads=await Promise.all(owners.map(owner=>service.uploadAsset(owner,file)));
  assert.notEqual(uploads[0].fileName,uploads[1].fileName);
  for(const [i,upload] of uploads.entries()){
    const row=saved.find(item=>item.fileName===upload.fileName);
    assert.equal(row.userId,owners[i]);
    assert.equal(row.sizeBytes,file.buffer.length);
    assert.equal(upload.sizeBytes,file.buffer.length);
    assert.match(upload.fileName,/^asset-[a-f0-9-]{36}\.png$/);
    assert.equal(upload.url,`/api/v1/memes/assets/${upload.fileName}`);
    assert.deepEqual(await fs.readFile(join(dir,upload.fileName)),file.buffer);
  }
});
