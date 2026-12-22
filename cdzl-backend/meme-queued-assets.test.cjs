const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {tmpdir} = require('node:os');
const {join} = require('node:path');
const {MemeService} = require('./src/meme/meme.service');

test('queued meme jobs recheck every slot before upload and preserve input order',async t=>{
  const dir = await fs.mkdtemp(join(tmpdir(),'meme-slot-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  for (const id of ['a','b']) await fs.writeFile(join(dir,id+'.png'),id);
  const calls=[];
  let row;
  const service = new MemeService({}, {
    async findOne({where}) {
      assert.equal(where.userId,'alice');
      if(where.id==='missing')return null;
      return {id:where.id,userId:where.id==='other'?'bob':'alice',fileName:where.id+'.png',mimeType:'image/png'};
    },
  }, {findOne:async()=>row,save:async item=>item,
    update:async (where,patch)=>{const ok=!!row&&Object.entries(where).every(([k,v])=>row[k]===v);
      if(ok)Object.assign(row,patch);return {affected:ok?1:0}}}, {
    async uploadImage(bytes){calls.push(bytes.toString());return bytes.toString();},
    async generate(_,images){calls.push(images);return 'result';},
    async fetchImage(){return {contentType:'image/gif',buffer:Buffer.from('fixture')};},
  });
  service.storageDir=dir;
  service.logger={warn(){}};
  for(const [userId,ids] of [['alice',['a','missing']],['alice',['a','other']],['alice',['a',null]],[null,[]],['alice',['b','a']]]) {
    row={id:'job',userId,status:'queued',assetIdsJson:JSON.stringify(ids)};
    await service.runGeneration('job');
    if(ids[0]!=='b') {
      assert.equal(row.status,userId ? 'failed' : 'queued');
      assert.deepEqual(calls,[]);
    } else {
      assert.equal(row.status,'succeeded');
      assert.deepEqual(calls,['b','a',[{name:'image0',id:'b'},{name:'image1',id:'a'}]]);
    }
  }
});
