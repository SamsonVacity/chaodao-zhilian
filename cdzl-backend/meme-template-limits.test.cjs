const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');

test('image slots are counted before quota admission, even when one owned image is reused',async()=>{
  let params;
  const svc=new MemeService({findOne:async()=>({infoJson:JSON.stringify({params})})},
    {count:async()=>1},{createQueryBuilder:assert.fail,save:assert.fail},{getTemplates:async()=>[]});
  for(const [rules,status] of [[{maxImages:1},400],[{max_images:0},400],[{minImages:2,maxImages:1},503],[{maxImages:1.5},503]]){
    params=rules;
    await assert.rejects(svc.createGeneration('alice',{templateKey:'fixture',assetIds:['a','a']}),{status});
  }
  assert.deepEqual(svc.queue,[]);
});
