const { test } = require('node:test');
const assert = require('node:assert/strict');
const { MemeService } = require('./src/meme/meme.service');

test('last daily slot is serialized per owner and failed writes release the next waiter', {timeout:3000}, async () => {
  const saved = [];
  const gate = Promise.withResolvers();
  const entered = Promise.withResolvers();
  let failOnce = true;
  const repo = {
    createQueryBuilder() {
      let id;
      return {
        where(_, params) { id = params.userId; return this; },
        andWhere() { return this; },
        async getCount() { return saved.filter(row => row.userId === id).length; },
      };
    },
    create: row => row,
    async save(row) {
      if (row.userId === 'alice') { entered.resolve(); await gate.promise; }
      if (row.userId === 'carol' && failOnce) { failOnce = false; throw new Error('fixture write failed'); }
      saved.push(row);
      return {...row,id:String(saved.length)};
    },
  };
  const svc = new MemeService({findOne:async()=>({})}, {}, repo, {getTemplates:async()=>[]});
  svc.dailyLimit = 1;
  svc.pump = () => {};
  const submit = id => svc.createGeneration(id, {templateKey:'fixture',texts:[],assetIds:[]});
  const alice = submit('alice');
  await entered.promise;
  const second = assert.rejects(submit('alice'), {status:403});
  await submit('bob');
  gate.resolve();
  await Promise.all([alice,second]);
  await Promise.all([assert.rejects(submit('carol'), /fixture write failed/), submit('carol')]);
  assert.deepEqual(saved.map(row=>row.userId), ['bob','alice','carol']);
  assert.equal(svc.queue.length,3);
  assert.equal(svc.admissions.size,0);
});
