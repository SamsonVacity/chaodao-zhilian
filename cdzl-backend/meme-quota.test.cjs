const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeController}=require('./src/meme/meme.controller');
const {MemeService}=require('./src/meme/meme.service');
test('daily usage uses the authenticated owner, independent of the 50-row history window',async()=>{
  const counts={alice:71,bob:3};
  const repo={createQueryBuilder(){let owner;return {
    where(sql,{userId}){assert.equal(sql,'g.userId = :userId');owner=userId;return this},
    andWhere(sql,{today}){assert.equal(sql,'g.createdAt >= :today');assert.equal(today.getHours(),0);return this},
    getCount:async()=>counts[owner],
  }}};
  const svc=new MemeService({findOne:async()=>({})},{},repo,{getTemplates:async()=>[]});
  svc.dailyLimit=60;
  const controller=new MemeController(svc);
  await assert.rejects(controller.usage({}),{status:403});
  assert.deepEqual(await controller.usage({user:{id:'alice'},query:{userId:'bob'}}),{used:71,limit:60,remaining:0});
  assert.deepEqual(await controller.usage({user:{id:'bob'}}),{used:3,limit:60,remaining:57});
  await assert.rejects(svc.createGeneration('alice',{templateKey:'fixture'}),{status:403});
  svc.dailyLimit=NaN;
  await assert.rejects(svc.createGeneration('bob',{templateKey:'fixture'}),{status:503});
  assert.deepEqual(svc.queue,[]);
});
