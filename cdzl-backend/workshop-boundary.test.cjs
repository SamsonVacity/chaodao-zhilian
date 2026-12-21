const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {GUARDS_METADATA}=require('@nestjs/common/constants');
const {MemeController}=require('./src/meme/meme.controller');
const {DramaController}=require('./src/drama/drama.controller');
test('bound workshop isolation, preview and revocation',async()=>{
  const drama='10000000-1234-4000-8000-123456789abc';
  const meme='20000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama;
  process.env.MEME_PERMISSION_SERVICE_ID=meme;
  let grant='read';
  const db={getRepository:()=>({findOne:async({where})=>where.serviceId===meme && grant?{...where,level:grant}:null})};
  const check=async(c,k,method='GET',user={id:'alice'})=>{
    const [Guard]=Reflect.getMetadata(GUARDS_METADATA,c);
    return new Guard(db).canActivate({getHandler:()=>c.prototype[k],switchToHttp:()=>({getRequest:()=>({user,method})})});
  };
  assert.equal(await check(MemeController,'preview','GET',null),true);
  assert.equal(await check(MemeController,'history'),true);
  await assert.rejects(check(DramaController,'list'),{status:403});
  await assert.rejects(check(DramaController,'sptp','GET',null),{status:401});
  await assert.rejects(check(MemeController,'generate','POST'),{status:403});
  grant='write';assert.equal(await check(MemeController,'generate','POST'),true);
  grant=null;await assert.rejects(check(MemeController,'asset'),{status:403});
  delete process.env.MEME_PERMISSION_SERVICE_ID;
  await assert.rejects(check(MemeController,'history'),{status:503});
});
