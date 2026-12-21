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
