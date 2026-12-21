const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;
test('render output storage commits once and compensates a rejected task update',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(await fs.readFile(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec('CREATE TABLE jobs(id uuid PRIMARY KEY, owner uuid, status text, name text)');
  const owner=randomUUID();await db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',4)`,[owner]);
  let rejectWrite=true;
  const update=conn=>async (where,patch)=>{
    if(rejectWrite && patch.status==='succeeded')throw Error('synthetic write failure');
    const r=await conn.query('UPDATE jobs SET status=$1,name=$2 WHERE id=$3 AND owner=$4 AND status=$5 RETURNING id',[patch.status,patch.fileName??null,where.id,where.userId,where.status]);
    return {affected:r.rows.length};
  };
  const manager={transaction:(_,run)=>db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows,getRepository:()=>({update:update(tx)})}))};
  const repo={manager,update:update(db),findOne:async({where})=>(await db.query('SELECT id,owner AS "userId",status FROM jobs WHERE id=$1',[where.id])).rows[0],
    save:async row=>{await db.query('UPDATE jobs SET status=$1 WHERE id=$2',[row.status,row.id]);return row}};
  const svc=new MemeService({},{},repo,{generate:async()=>'fixture',fetchImage:async()=>({contentType:'image/gif',buffer:Buffer.from('test')})});
  svc.logger={warn(){}};svc.storageDir=await fs.mkdtemp(join(prefix,'output-'));
  process.env.MEME_STORAGE_LEDGER='enabled';t.after(()=>{delete process.env.MEME_STORAGE_LEDGER});
  const run=async()=>{const id=randomUUID();await db.query(`INSERT INTO jobs VALUES ($1,$2,'queued',NULL)`,[id,owner]);await svc.runGeneration(id);return (await db.query('SELECT * FROM jobs WHERE id=$1',[id])).rows[0]};
  assert.equal((await run()).status,'failed');assert.deepEqual(await fs.readdir(svc.storageDir),[]);
  assert.equal((await db.query('SELECT * FROM resource_events')).rows.length,0);
  rejectWrite=false;
  const saved=await run();assert.equal(saved.status,'succeeded');
  await svc.runGeneration(saved.id);
  assert.equal((await run()).status,'failed');
  assert.deepEqual(await fs.readdir(svc.storageDir),[saved.name]);
  assert.equal(await fs.readFile(join(svc.storageDir,saved.name),'utf8'),'test');
  assert.deepEqual((await db.query('SELECT count(*)::int AS events,sum(delta)::int AS used FROM resource_events')).rows[0],{events:2,used:4});
});
