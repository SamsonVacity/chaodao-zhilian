const {test} = require('node:test');
const assert = require('node:assert/strict');
const {MemeService} = require('./src/meme/meme.service');

test('only owned inputs enter the queue; repeated slots retain their order',async()=>{
  const assets=[{id:'a',userId:'alice'},{id:'b',userId:'bob'},{id:'old',userId:null}];
  const saved=[];
  const service=new MemeService({findOne:async()=>({infoJson:'{"minImages":1,"maxImages":3}'})}, {
    async count({where}) {
      assert.ok(where.every(slot=>slot.userId==='alice'));
      return assets.filter(row=>where.some(slot=>slot.id===row.id && slot.userId===row.userId)).length;
    },
  }, {
    createQueryBuilder:()=>({where(){return this},andWhere(){return this},getCount:async()=>0}),
    create:row=>row,save:async row=>{saved.push(row);return {...row,id:'demo'}},
  }, {getTemplates:async()=>[]});
  service.pump=()=>{};
  const dto=assetIds=>({templateKey:'fixture',assetIds,texts:[]});
  await assert.rejects(service.createGeneration('',dto(['a'])),{status:403});
  for(const id of [null,' '])await assert.rejects(service.createGeneration('alice',dto([id])),{status:400});
  for(const id of ['b','old','absent'])await assert.rejects(service.createGeneration('alice',dto(['a',id])),{status:403});
  assert.deepEqual(saved,[]);
  assert.deepEqual(service.queue,[]);
  const input=dto(['a','a']);
  const result=service.createGeneration('alice',input);
  input.assetIds[1]='b';
  await result;
  assert.equal(saved[0].userId,'alice');
  assert.deepEqual(JSON.parse(saved[0].assetIdsJson),['a','a']);
  assert.deepEqual(service.queue,['demo']);
});
