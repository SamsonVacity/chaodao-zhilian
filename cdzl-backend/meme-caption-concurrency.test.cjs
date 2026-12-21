const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');
test('caption admission is per owner and releases after failure and success',async()=>{
  const svc=new MemeService({},{},{},{});
  const gate=Promise.withResolvers();
  const calls=[];
  svc.requestCaption=async scene=>{calls.push(scene);return scene==='slow'?gate.promise:[scene]};
  const first=svc.makeCaption('alice','slow');
  await assert.rejects(svc.makeCaption('alice','duplicate'),{status:409});
  assert.deepEqual(await svc.makeCaption('bob','independent'),['independent']);
  gate.reject(new Error('offline'));
  await assert.rejects(first,/offline/);
  assert.deepEqual(await svc.makeCaption('alice','retry'),['retry']);
  assert.deepEqual(await svc.makeCaption('alice','again'),['again']);
  assert.deepEqual(calls,['slow','independent','retry','again']);
});
