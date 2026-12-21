const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {MemeService} = require('./src/meme/meme.service');
const {personalScope} = require('./src/auth/workspace-scope');

// Keep the same principal resolution and service calls as in the application.
// No startup hooks, database, filesystem or model requests.
test('concurrent owner history and detail calls stay bound to their authenticated principals', async () => {
  const records = ['alice','bob',null].map((userId,i)=>({id:`fixture-${i}`,userId}));
  const reads=[];
  const select = async where => {
    assert.ok(where.userId);
    reads.push({...where});
    await new Promise(resolve=>setImmediate(resolve));
    return records.filter(row=>Object.entries(where).every(([k,v])=>row[k]===v));
  };
  const repo = {
    find: ({where})=>select(where),
    findOne: async ({where})=>(await select(where))[0]??null,
    findOneBy: async where=>(await select(where))[0]??null,
    findAndCount: async ({where})=>{const rows=await select(where);return [rows,rows.length]},
    count: async ({where})=>(await select(where)).length,
  };
  const service = new MemeService(repo,repo,repo,{});
  service.toView = ({id})=>({id});
  await Promise.all(records.slice(0,2).map(async row=>{
    const {ownerId}=personalScope({id:row.userId});
    const history=await service.listGenerations(ownerId);
    const items=Array.isArray(history)?history:history.items;
    assert.deepEqual(items,[{id:row.id}]);
    assert.deepEqual(await service.getGeneration(ownerId,items[0].id),items[0]);
    for(const other of records.filter(item=>item!==row)) {
      await assert.rejects(service.getGeneration(ownerId,other.id),{status:404});
    }
  }));
  assert.deepEqual(new Set(reads.map(q=>q.userId)),new Set(['alice','bob']));
});
