const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {GUARDS_METADATA}=require('@nestjs/common/constants');
const {MemeController}=require('./src/meme/meme.controller');
test('a single registered guard rechecks live grants and follows a changed binding',async()=>{
  const first='20000000-1234-4000-8000-123456789abc';
  process.env.MEME_PERMISSION_SERVICE_ID=first;
  process.env.DRAMA_PERMISSION_SERVICE_ID='10000000-1234-4000-8000-123456789abc';
  let repositories=0,queries=0,enabled=true;
  const [Guard]=Reflect.getMetadata(GUARDS_METADATA,MemeController);
  const guard=new Guard({getRepository(){repositories++;return {findOne:async({where})=>{
    queries++;
    return enabled && where.serviceId===first && where.userId==='alice'?{...where,level:'read'}:null;
  }}}});
  const check=id=>guard.canActivate({getHandler:()=>MemeController.prototype.history,switchToHttp:()=>({getRequest:()=>({method:'GET',user:{id}})})});
  assert.equal(await check('alice'),true);
  await assert.rejects(check('bob'),{status:403});
  enabled=false;
  await assert.rejects(check('alice'),{status:403});
  enabled=true;
  process.env.MEME_PERMISSION_SERVICE_ID='30000000-1234-4000-8000-123456789abc';
  await assert.rejects(check('alice'),{status:403});
  assert.equal(repositories,1);
  assert.equal(queries,4);
});
