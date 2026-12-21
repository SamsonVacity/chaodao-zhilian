const {test}=require('node:test');
const assert=require('node:assert/strict');
const {changeResource}=require('./src/resources/ledger');
test('malformed ledger commands stop before acquiring a budget lock',async()=>{
  const key={owner:'alice',resource:'meme_generation',operation:'task-1'};
  const tx={query:assert.fail};
  for(const invalid of [null,{...key,owner:1},{...key,owner:' alice'},{...key,operation:'task-1 '},{...key,operation:{}},{...key,resource:'unknown'}]){
    await assert.rejects(changeResource(tx,invalid,'reserved',1),{status:400});
  }
  for(const [target,units] of [['other',1],['released',1],['reserved',0],['settled',1.5]]){
    await assert.rejects(changeResource(tx,key,target,units),{status:400});
  }
});
