const {test} = require('node:test');
const assert = require('node:assert/strict');
const {MemeController} = require('./src/meme/meme.controller');
const {MemeService} = require('./src/meme/meme.service');
const {Public} = require('./src/common/decorators/public.decorator');

test('only the template preview remains public; private bytes use the request principal', async()=>{
  const seen=[];
  const c = new MemeController({async readOwnedFile(id,name){
    seen.push([id,name]);return {buffer:Buffer.from('fixture'), contentType:'image/gif'};
  }});
  const probe={method(){}};
  Public()(probe,'method',Object.getOwnPropertyDescriptor(probe,'method'));
  const keys=Reflect.getMetadataKeys(probe.method);
  assert.ok(keys.length);
  for(const key of keys){
    assert.equal(Reflect.getMetadata(key,c.preview),Reflect.getMetadata(key,probe.method));
    assert.equal(Reflect.getMetadata(key,c.asset),undefined);
  }
  const headers={};let bytes;
  await c.asset('fixture.gif',{setHeader(k,v){headers[k]=v},send(data){bytes=data}},
    {user:{id:'alice'},query:{userId:'bob'}});
  assert.deepEqual(seen,[['alice','fixture.gif']]);
  assert.equal(headers['Cache-Control'],'private, no-store');
  assert.equal(headers['Content-Type'],'image/gif');
  assert.equal(bytes.toString(),'fixture');
});

test('missing principal and mismatched records never reach file reads',async()=>{
  const repo={findOne:async()=>({userId:'bob',fileName:'source.png'})};
  const service=new MemeService({},repo,{},{});
  service.readFileBytes=assert.fail;
  const controller=new MemeController(service);
  const res={setHeader(){},send:assert.fail};
  await assert.rejects(controller.asset('source.png',res,{}),{status:403});
  await assert.rejects(controller.asset('source.png',res,{user:{id:'alice'}}),{status:404});
});
