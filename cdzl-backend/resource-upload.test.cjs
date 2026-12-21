const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;
test('upload reserves actual bytes, denies overage and compensates a failed insert',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(await fs.readFile(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec('CREATE TABLE uploads(owner_id uuid, name text, size int CHECK(size<>3))');
  const owner=randomUUID();await db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',6)`,[owner]);
  const manager={transaction:(mode,run)=>db.transaction(tx=>run({
    query:async(sql,args)=>(await tx.query(sql,args)).rows,
    getRepository:()=>({save:async row=>{await tx.query('INSERT INTO uploads VALUES ($1,$2,$3)',[row.userId,row.fileName,row.sizeBytes]);return {...row,id:randomUUID()}}}),
  }))};
  const svc=new MemeService({},{manager,create:x=>x,save:assert.fail},{},{});
  process.env.MEME_STORAGE_LEDGER='enabled';t.after(()=>{delete process.env.MEME_STORAGE_LEDGER});
  svc.storageDir=await fs.mkdtemp(join(prefix,'images-'));
  const upload=(n,id=owner)=>svc.uploadAsset(id,{originalname:'fixture.png',mimetype:'image/png',size:1,buffer:Buffer.alloc(n)});
  await assert.rejects(upload(3),/uploads_size_check/);
  assert.deepEqual(await fs.readdir(svc.storageDir),[]);
  await assert.rejects(upload(2,randomUUID()),{status:403});
  const first=await upload(4);
  await assert.rejects(upload(4),{status:403});
  assert.deepEqual(await fs.readdir(svc.storageDir),[first.fileName]);
  await upload(2);
  const result=await db.query('SELECT sum(delta)::int AS used,count(*)::int AS events,(SELECT count(*)::int FROM uploads) AS files FROM resource_events');
  assert.deepEqual(result.rows[0],{used:6,events:4,files:2});
});
