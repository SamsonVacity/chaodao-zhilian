const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {MemeService} = require('./src/meme/meme.service');

for (const owner of ['fixture-a','fixture-b']) {
  test(`generation detail is selected by owner and record together: ${owner}`, async () => {
    const calls = [];
    const repo = {
      async findOne({where}) { calls.push(where); return null; },
      async findOneBy(where) { calls.push(where); return null; },
    };
    const service = new MemeService(repo, repo, repo, {});
    const id = '12345678-1234-4abc-8123-456789abcdef';
    const result = await service.getGeneration(owner,id).catch(error=>{
      assert.equal(error.getStatus(),404);
      return null;
    });
    assert.equal(result,null);
    assert.deepEqual(calls,[{userId:owner,id}]);
  });
}

test('matching generation ID resolves only for its owner; unassigned records remain invisible',async()=>{
  const records = [
    {id:'a',userId:'alice'}, {id:'b',userId:'bob'}, {id:'old',userId:null},
  ];
  const select = where => records.find(row=>Object.entries(where).every(([key,value])=>row[key]===value)) ?? null;
  const repo = {findOne:async ({where})=>select(where),findOneBy:async where=>select(where)};
  const service = new MemeService(repo,repo,repo,{});
  service.toView = row => ({id:row.id});
  for(const owner of ['alice','bob']) {
    for(const row of records) {
      if(row.userId===owner) {
        const detail=await service.getGeneration(owner,row.id);
        assert.equal(detail.id,row.id);
      } else {
        await assert.rejects(service.getGeneration(owner,row.id),{status:404});
      }
    }
  }
});
