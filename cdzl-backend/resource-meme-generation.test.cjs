const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;
test('generation budget follows the real queue through failure, retry and storage settlement',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(await fs.readFile(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.exec('CREATE TABLE jobs(id uuid PRIMARY KEY,owner uuid,status text,info jsonb)');
  const owner=randomUUID();
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'meme_generation',1),($1,'storage_bytes',4)`,[owner]);
  const tasks=c=>({
    create:r=>r,
    insert:r=>c.query('INSERT INTO jobs VALUES ($1,$2,$3,$4)',[r.id,r.userId,r.status,JSON.stringify(r)]),
    findOneByOrFail:async w=>(await c.query('SELECT info FROM jobs WHERE id=$1 AND owner=$2',[w.id,w.userId])).rows[0].info,
    findOne:async({where})=>{const r=(await c.query('SELECT * FROM jobs WHERE id=$1',[where.id])).rows[0];return {...r.info,status:r.status}},
    save:async r=>{await c.query('UPDATE jobs SET status=$1 WHERE id=$2',[r.status,r.id]);return r},
    update:async(w,p)=>({affected:(await c.query('UPDATE jobs SET status=$1 WHERE id=$2 AND owner=$3 AND status=$4 RETURNING id',[p.status,w.id,w.userId,w.status])).rows.length}),
  });
  const manager={transaction:(_,run)=>db.transaction(tx=>run({query:async(sql,args)=>(await tx.query(sql,args)).rows,getRepository:()=>tasks(tx)}))};
  let size=5;
  const svc=new MemeService({findOne:async()=>({})},{},{...tasks(db),manager},{getTemplates:async()=>[],generate:async()=>'fixture',fetchImage:async()=>({contentType:'image/gif',buffer:Buffer.alloc(size)})});
  svc.logger={warn(){}};svc.storageDir=await fs.mkdtemp(join(prefix,'images-'));
  svc.dailyUsage=async()=>({remaining:50,limit:50});svc.pump=()=>{};
  process.env.MEME_GENERATION_LEDGER=process.env.MEME_STORAGE_LEDGER='enabled';
  t.after(()=>{delete process.env.MEME_GENERATION_LEDGER;delete process.env.MEME_STORAGE_LEDGER});
  const submit=()=>svc.createGeneration(owner,{templateKey:'demo',texts:[],assetIds:[]});
  const states=async()=> (await db.query(`SELECT state FROM resource_events WHERE resource='meme_generation' ORDER BY seq`)).rows.map(r=>r.state);
  await submit();await assert.rejects(submit(),{status:403});assert.equal(svc.queue.length,1);
  await svc.runGeneration(svc.nextTask(()=>true).id);assert.deepEqual(await states(),['reserved','released']);
  assert.deepEqual(await fs.readdir(svc.storageDir),[]);
  size=4;await submit();const id=svc.nextTask(()=>true).id;await svc.runGeneration(id);await svc.runGeneration(id);
  assert.deepEqual(await states(),['reserved','released','reserved','settled']);
  assert.equal((await fs.readdir(svc.storageDir)).length,1);
  await assert.rejects(submit(),{status:403});assert.equal(svc.queue.length,0);
});
