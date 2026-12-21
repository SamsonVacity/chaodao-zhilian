const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');

test('stale queue entries cannot rewrite completed jobs or unassigned history',async()=>{
  let row;
  const saved=[];
  const service=new MemeService({}, {}, {
    findOne:async({where})=>{assert.equal(where.id,'job');return row},
    save:async item=>saved.push({...item}),
  },{generate:assert.fail});
  await service.runGeneration('');
  for(const [userId,status] of [[null,'queued'],[' ','queued'],['alice','processing'],['bob','succeeded'],['alice','failed']]){
    row={id:'job',userId,status};
    await service.runGeneration('job');
    assert.deepEqual(row,{id:'job',userId,status});
  }
  assert.deepEqual(saved,[]);
});
