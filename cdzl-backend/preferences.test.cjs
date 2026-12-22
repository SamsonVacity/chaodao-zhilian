const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {PreferencesService}=require('./src/preferences/preferences.service');
const prefix=process.env.CDZL_PG_FIXTURE;

test('personal preferences stay per account and reject invalid input',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const bare=new PGlite('memory://');t.after(()=>bare.close());
  const missing=new PreferencesService({query:async(sql,args)=>(await bare.query(sql,args)).rows});
  assert.deepEqual(await missing.all(randomUUID()),{},'缺表时读路径降级为空而不是报错');
  await assert.rejects(missing.set(randomUUID(),'theme','dark'),/relation .* does not exist|42P01/);

  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/preferences/user-preferences.sql'),'utf8'));
  const service=new PreferencesService({query:async(sql,args)=>(await db.query(sql,args)).rows});
  const alice=randomUUID(),bob=randomUUID();

  await service.set(alice,'theme','light');
  await service.set(alice,'theme','dark');
  assert.deepEqual(await service.all(alice),{theme:'dark'},'同名偏好覆盖写入');
  assert.deepEqual(await service.all(bob),{},'账号之间互不可见');

  await service.set(alice,'studio.layout','compact');
  assert.deepEqual(await service.all(alice),{theme:'dark','studio.layout':'compact'});

  await assert.rejects(service.set(alice,'Bad Key','x'),/偏好名/);
  await assert.rejects(service.set(alice,'theme',123),/字符串/);
  await assert.rejects(service.set(alice,'theme','x'.repeat(4097)),/4096/);
  await assert.rejects(service.set(alice,'_leading','x'),/偏好名/);

  assert.equal(await service.remove(alice,'theme'),1);
  assert.equal(await service.remove(alice,'theme'),0);
  assert.deepEqual(await service.all(alice),{'studio.layout':'compact'});
  assert.equal(await service.remove(bob,'studio.layout'),0,'不能删别人的偏好');
  assert.deepEqual(await service.all(alice),{'studio.layout':'compact'});
});
