const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {tmpdir}=require('node:os');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');

test('an unavailable second image stops the whole batch before the first upload',async t=>{
  const dir=await fs.mkdtemp(join(tmpdir(),'meme-input-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  await fs.writeFile(join(dir,'one.png'),'fixture');
  await fs.writeFile(join(dir,'empty.png'),'');
  await fs.mkdir(join(dir,'folder.png'));
  const calls=[];
  let row;
  const service=new MemeService({}, {findOne:async({where})=>({...where,fileName:where.id+'.png'})},
    {findOne:async()=>row,save:async item=>item,
      update:async (where,patch)=>{const ok=!!row&&Object.entries(where).every(([k,v])=>row[k]===v);
        if(ok)Object.assign(row,patch);return {affected:ok?1:0}}},
    {uploadImage:async()=>calls.push('upload'),generate:async()=>calls.push('generate')});
  service.storageDir=dir;
  service.logger={warn(){}};
  for(const id of ['missing','empty','folder']){
    row={id:'job',userId:'fixture',status:'queued',assetIdsJson:JSON.stringify(['one',id])};
    await service.runGeneration(row.id);
    assert.equal(row.status,'failed');
    assert.equal(row.error,'素材文件不可用，请重新上传');
    assert.deepEqual(calls,[]);
  }
});
