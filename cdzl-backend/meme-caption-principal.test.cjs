const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeController}=require('./src/meme/meme.controller');
const {MemeService}=require('./src/meme/meme.service');

test('caption uses only authenticated principal and cannot send an ownerless request',async t=>{
  const calls=[];
  const controller=new MemeController({makeCaption:(...args)=>calls.push(args)});
  controller.caption({scene:' example ',count:2,tone:'fixture',userId:'bob'},{user:{id:'alice'}});
  assert.deepEqual(calls,[['alice','example',2,'fixture']]);
  const service=new MemeService({}, {}, {}, {});
  const fetch=t.mock.method(globalThis,'fetch',assert.fail);
  await assert.rejects(new MemeController(service).caption({scene:'fixture'},{}),{status:403});
  assert.equal(fetch.mock.callCount(),0);
});

test('caption errors do not expose upstream response text',async t=>{
  process.env.MEME_AI_API_KEY='synthetic-fixture';
  process.env.MODELS_SERVICE_URL='http://example.invalid';
  t.mock.method(globalThis,'fetch',async()=>new Response('private upstream diagnostic',{status:502}));
  const controller=new MemeController(new MemeService({}, {}, {}, {}));
  await assert.rejects(controller.caption({scene:'fixture'},{user:{id:'alice'}}),err=>{
    assert.equal(err.getStatus(),503);
    assert.doesNotMatch(err.message,/private upstream/);
    return true;
  });
});
