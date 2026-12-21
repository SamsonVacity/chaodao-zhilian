const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {DramaController} = require('./src/drama/drama.controller');
const {PATH_METADATA, HTTP_CODE_METADATA} = require('@nestjs/common/constants');
const input = {projectId:'demo', ep:'EP001', confirm:true};
const taskId = '1234567812344abc8123456789abcdef';

test('submission rejects implicit confirmation and unexpected fields before dispatch', async () => {
  const controller = new DramaController({json:assert.fail}, {});
  for (const body of [null, {}, {...input, confirm:'true'}, {...input, confirm:false}, {...input, ep:'1'},
    {...input, projectId:' '}, {...input, workflow:{}}, {...input, owner:'other'}]) {
    await assert.rejects(controller.submitRender(body), {status:400});
  }
});

test('forward exactly once, expose only public task acknowledgement, never retry unknown responses', async () => {
  const calls = [];
  let result;
  const controller = new DramaController({json:async (...args)=>{calls.push(args);return result}}, {});
  assert.equal(Reflect.getMetadata(PATH_METADATA,controller.submitRender),'renders/submit');
  assert.equal(Reflect.getMetadata(HTTP_CODE_METADATA,controller.submitRender),202);
  for (const state of ['acknowledged','unconfirmed']) {
    result = {state,taskId,privateField:'omitted'};
    assert.deepEqual(await controller.submitRender(input),{state,taskId});
  }
  result = {state:'success'};
  await assert.rejects(controller.submitRender(input),{status:502});
  assert.equal(calls.length,3);
  for (const call of calls) assert.deepEqual(call,['/api/renders/submit',{method:'POST',timeoutMs:35000,body:input}]);
});
