const {test}=require('node:test');
const assert=require('node:assert/strict');
const {Module}=require('@nestjs/common');
const {NestFactory}=require('@nestjs/core');
const {AuditService}=require('./src/audit/audit.service');
const {AuditController}=require('./src/audit/audit.controller');
test('workshop audit history uses the target account, not the operator, and projects only grant fields',async t=>{
  const target='30000000-1234-4000-8000-123456789abc';
  const calls=[];
  const audit=new AuditService({find:async options=>{
    calls.push(options);
    return [{id:'one',userId:'operator',targetName:'drama',action:'revoke',status:'success',before:{level:'write'},after:{level:null},details:{outcome:'write_completed',internal:'omit'},errorMessage:'omit'}];
  }},{},{});
  class Fixture {}
  Module({controllers:[AuditController],providers:[{provide:AuditService,useValue:audit}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  let role='user';app.use((req,res,next)=>{req.user={id:'operator',role};next()});
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/admin/audit/workshops/';
  for(role of ['user','maintainer'])assert.equal((await fetch(base+target)).status,403);
  role='admin';assert.equal((await fetch(base+'invalid')).status,400);assert.equal(calls.length,0);
  const res=await fetch(base+target+'?userId=other');assert.equal(res.status,200);
  assert.equal(res.headers.get('cache-control'),'private, no-store');
  const [row]=await res.json();assert.equal(row.actorId,'operator');assert.equal(row.targetUserId,target);
  assert.equal(row.before.level,'write');assert.equal(row.after.level,null);assert.equal(row.outcome,'write_completed');
  assert.doesNotMatch(JSON.stringify(row),/omit/);
  assert.equal(calls[0].where.resourceId,target);assert.equal(calls[0].where.resource,'permission');
  assert.deepEqual(calls[0].where.targetName.value,['drama','meme']);assert.equal(calls[0].take,30);
});
