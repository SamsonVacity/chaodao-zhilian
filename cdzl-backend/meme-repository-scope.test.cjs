const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {MemeService} = require('./src/meme/meme.service');

const rows = [
  {id:'one', userId:'fixture-a'},
  {id:'two', userId:'fixture-b'},
  {id:'legacy', userId:null},
];

for (const owner of ['fixture-a','fixture-b']) {
  test(`generation history only queries rows for ${owner}`, async () => {
    const queries = [];
    function select(where) {
      queries.push(where);
      assert.equal(where.userId, owner);
      return rows.filter(row => row.userId === where.userId).map(row => ({...row}));
    }
    const repo = {
      async find({where}) { return select(where); },
      async findAndCount({where}) { const result = select(where); return [result,result.length]; },
      async count({where}) { return select(where).length; },
    };
    const service = new MemeService(repo,repo,repo,{});
    service.toView = row => ({id:row.id});
    const history = await service.listGenerations(owner);
    assert.ok(queries.length > 0);
    const items = Array.isArray(history) ? history : history.items;
    assert.deepEqual(items.map(item=>item.id),rows.filter(row=>row.userId===owner).map(row=>row.id));
  });
}
