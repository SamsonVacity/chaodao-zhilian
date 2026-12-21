const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');

test('required captions must contain text before admission; optional slots keep their positions',async()=>{
  const saved=[];
  const svc=new MemeService({findOne:async()=>({infoJson:'{"params":{"minTexts":2,"maxTexts":3}}'})},{},{
    create:r=>r,save:async row=>{saved.push(row);return {...row,id:'fixture'}},
  },{getTemplates:async()=>[]});
  let admissions=0;
  svc.dailyUsage=async()=>{admissions++;return {remaining:1,limit:1}};
  svc.pump=()=>{};
  const submit=texts=>svc.createGeneration('alice',{templateKey:'demo',texts});
  for (const value of [['first','  '],['','\t','last'],['a',null],['a','b','c','d'],'ab']) {
    await assert.rejects(submit(value),{status:400});
  }
  assert.equal(admissions,0);
  assert.deepEqual(saved,[]);
  const input=['first','','last'];
  const pending=submit(input);
  input[0]='changed';
  await pending;
  assert.equal(admissions,1);
  assert.deepEqual(JSON.parse(saved[0].textsJson),['first','','last']);
});
