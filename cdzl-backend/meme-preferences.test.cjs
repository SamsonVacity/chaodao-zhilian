const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeController}=require('./src/meme/meme.controller');
const {MemeService}=require('./src/meme/meme.service');
test('independent clients share explicit settings for the same owner only',async()=>{
  const rows=new Map();
  const repo={async query(sql,args){
    const [owner,value]=args;
    if(sql.startsWith('INSERT')){
      assert.match(sql,/ON CONFLICT \(user_id\) DO UPDATE/);
      rows.set(owner,value);
    }else assert.match(sql,/WHERE user_id = \$1/);
    return rows.has(owner)?[{loop_gif:rows.get(owner)}]:[];
  }};
  const device=()=>new MemeController(new MemeService({},{},repo,{}));
  const alice={user:{id:'alice'}},bob={user:{id:'bob'}};
  assert.deepEqual(await device().loopPreference(alice),{loopGif:null});
  await device().saveLoopPreference(alice,{loopGif:false});
  assert.deepEqual(await device().loopPreference(alice),{loopGif:false});
  assert.deepEqual(await device().loopPreference(bob),{loopGif:null});
  await device().saveLoopPreference(bob,{loopGif:true});
  assert.deepEqual(await device().loopPreference(alice),{loopGif:false});
  assert.throws(()=>device().saveLoopPreference(alice,{loopGif:true,userId:'bob'}),{status:400});
  assert.throws(()=>device().saveLoopPreference(alice,{loopGif:'false'}),{status:400});
  await assert.rejects(device().loopPreference({}),{status:403});
  repo.query=async()=>{throw Error('offline')};
  await assert.rejects(device().saveLoopPreference(alice,{loopGif:true}),{status:503});
});
