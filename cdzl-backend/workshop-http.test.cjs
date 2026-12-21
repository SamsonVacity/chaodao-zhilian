// Local integration of Nest routing and controller guards. Synthetic principal only;
// the JWT strategy and PostgreSQL are deliberately outside this test boundary.
const {test}=require('node:test');
const assert=require('node:assert/strict');
require('reflect-metadata');
const {Module}=require('@nestjs/common');
const {NestFactory}=require('@nestjs/core');
const {DataSource}=require('typeorm');
const {MemeController}=require('./src/meme/meme.controller');
const {DramaController}=require('./src/drama/drama.controller');
const {PermissionsService}=require('./src/permissions/permissions.service');

test('Nest applies workshop grants on each HTTP request before invoking handlers',{timeout:15000},async t=>{
  const drama='10000000-1234-4000-8000-123456789abc';
  const meme='20000000-1234-4000-8000-123456789abc';
  process.env.DRAMA_PERMISSION_SERVICE_ID=drama;
  process.env.MEME_PERMISSION_SERVICE_ID=meme;
  const grants=new Map();
  const active=new Set(['alice','bob']);
  const key=r=>JSON.stringify([r.userId,r.serviceId]);
  const repo={create:r=>r,save:async r=>{grants.set(key(r),r);return r;},
    delete:async where=>grants.delete(key(where)),
    findOne:async({where})=>{
      if(where.user && (!active.has(where.userId)||where.user.isActive!==true)) return null;
      return grants.get(key(where));
    }};
  const svc=new PermissionsService(repo);
  await svc.upsert('alice',meme,'read');
  await svc.upsert('bob',drama,'read');
  const calls=[];
  const memeFixture={listGenerations:id=>{calls.push(id);return []},
    createGeneration:id=>{calls.push(id);return {status:'queued'}},
    getPreview:()=>({buffer:Buffer.from('preview'),contentType:'image/png'})};
  const dramaFixture={json:path=>{calls.push(path);return {items:[]}}};
  const [Meme]=Reflect.getMetadata('design:paramtypes',MemeController);
  const [Drama,Audit]=Reflect.getMetadata('design:paramtypes',DramaController);
  class FixtureModule {}
  Module({controllers:[DramaController,MemeController],providers:[
    {provide:DataSource,useValue:{getRepository:()=>repo}},
    {provide:Meme,useValue:memeFixture},{provide:Drama,useValue:dramaFixture},{provide:Audit,useValue:{}},
  ]})(FixtureModule);
  const app=await NestFactory.create(FixtureModule,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.use((req,res,next)=>{
    const id=req.headers['x-fixture-actor'];
    if(id==='alice'||id==='bob')req.user={id};
    next();
  });
  await app.listen(0,'127.0.0.1');
  const base=await app.getUrl();
  async function check(actor,path,status,method='GET'){
    const headers=actor?{'x-fixture-actor':actor}:{};
    const before=calls.length;
    const response=await fetch(base+path,{method,headers,redirect:'error'});
    await response.arrayBuffer();
    assert.equal(response.status,status,`${actor} ${method} ${path} got ${response.status}`);
    if(status>=400)assert.equal(calls.length,before);
  }
  const history='/memes/generations', catalog='/drama/renders?projectId=demo&ep=EP001';
  await check(null,'/memes/templates/fixture/preview',200);
  await check(null,history,401);
  await check('alice',history,200);
  await check('alice',history,403,'POST');
  await check('alice',catalog,403);
  await check('bob',catalog,200);
  await check('bob','/drama/llm/probe',403);
  await svc.upsert('alice',meme,'write');
  await check('alice',history,202,'POST');
  active.delete('alice');
  await check('alice',history,403);
  active.add('alice');
  await svc.revoke('alice',meme);
  await check('alice',history,403);
  await check('bob',catalog,200);
  process.env.MEME_PERMISSION_SERVICE_ID=drama;
  await check('bob',catalog,503);
  await check(null,'/memes/templates/fixture/preview',200);
  assert.deepEqual(calls,['alice','/api/renders','alice','/api/renders']);
});
