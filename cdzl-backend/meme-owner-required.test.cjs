const {test} = require('node:test');
const assert = require('node:assert/strict');
const {MemeService} = require('./src/meme/meme.service');

test('incomplete meme history selectors stop before the repository is called', async () => {
  const repo = {find:assert.fail, findOne:assert.fail};
  const service = new MemeService({}, {}, repo, {});
  for (const missing of [null, undefined, '', '  ', 0, []]) {
    await assert.rejects(service.listGenerations(missing), {status:403});
    await assert.rejects(service.getGeneration(missing,'fixture'), {status:403});
    await assert.rejects(service.getGeneration('alice',missing), {status:400});
  }
});
