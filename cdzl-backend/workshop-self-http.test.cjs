const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module}=require('@nestjs/common');
const {NestFactory}=require('@nestjs/core');
const {PermissionsModule}=require('./src/permissions/permissions.module');
const {PermissionsService}=require('./src/permissions/permissions.service');
const {WorkshopSelfController}=require('./src/permissions/workshop-self.controller');
test('personal workshop HTTP summary ignores supplied account and refreshes after revocation',async t=>{
  assert.ok(Reflect.getMetadata('controllers',PermissionsModule).includes(WorkshopSelfController));
  const drama='10000000-1234-4000-8000-123456789abc';
  const meme='20000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama;
  process.env.MEME_PERMISSION_SERVICE_ID=meme;
  const grants=new Map([['alice',drama],['bob',meme]]);
  const service=new PermissionsService({findOne:async({where})=>grants.get(where.userId)===where.serviceId?{...where,level:'write'}:null});
  class Fixture {}
  Module({controllers:[WorkshopSelfController],providers:[{provide:PermissionsService,useValue:service}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.setGlobalPrefix('api/v1');
  app.use((req,res,next)=>{if(req.headers['x-fixture'])req.user={id:req.headers['x-fixture']};next()});
  await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/api/v1/permissions/me/workshops?userId=bob';
  assert.equal((await fetch(url)).status,401);
  async function read(actor){
    const response=await fetch(url,{headers:{'x-fixture':actor}});
    assert.equal(response.status,200);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
    const rows=await response.json();
    assert.equal(rows.length,2);
    for(const row of rows) assert.deepEqual(Object.keys(row).sort(),['app','canRead','canWrite','configured','level']);
    return rows.filter(row=>row.canWrite).map(row=>row.app);
  }
  assert.deepEqual(await Promise.all([read('alice'),read('bob')]),[['drama'],['meme']]);
  grants.delete('alice');
  assert.deepEqual(await read('alice'),[]);
});
