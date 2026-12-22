const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;
test('restarted meme processor reconciles a file published before an uncertain DB acknowledgement',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','ledger-integrity'])await db.exec(await fs.readFile(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  await db.exec(`CREATE TABLE jobs(id uuid PRIMARY KEY,"userId" uuid,status text,"fileName" text,
    "sizeBytes" bigint,"mimeType" text,frames int,error text,assetIdsJson text,textsJson text,optionsJson text)`);
  const owner=randomUUID(),id=randomUUID(),operation=`output:${id}`,size=4;
  await db.query("INSERT INTO resource_budgets VALUES ($1,'storage_bytes',20)",[owner]);
  await db.query(`INSERT INTO jobs VALUES($1,$2,'queued',NULL,NULL,NULL,NULL,NULL,'[]','[]','{}')`,[id,owner]);
  await db.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'storage_bytes',$2,'reserved',$3,$3)`,[owner,operation,size]);
  const port=conn=>({query:async(sql,args)=>(await conn.query(sql,args)).rows,getRepository:()=>({
    findOne:async({where})=>(await conn.query('SELECT * FROM jobs WHERE id=$1 AND "userId"=$2 FOR UPDATE',[where.id,where.userId])).rows[0],
    save:async row=>{await conn.query('UPDATE jobs SET status=$1,error=$2 WHERE id=$3',[row.status,row.error,row.id]);return row},
    update:async(w,p)=>({affected:(await conn.query('UPDATE jobs SET status=$1,"fileName"=$2,"sizeBytes"=$3,"mimeType"=$4,frames=$5,error=$6 WHERE id=$7 AND "userId"=$8 AND status=$9 RETURNING id',
      [p.status,p.fileName??null,p.sizeBytes??null,p.mimeType??null,p.frames??null,p.error??null,w.id,w.userId,w.status])).rows.length}),
  })});
  const directory=await fs.mkdtemp(join(prefix,'published-'));
  let attempts=0;
  const manager={transaction:async(_,run)=>{
    const result=await db.transaction(tx=>run(port(tx)));
    if(++attempts===1)throw Error('uncertain transaction acknowledgement');
    return result;
  }};
  let current={id,"userId":owner,status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'};
  const repo={manager,findOne:async()=>({...current}),
    save:async row=>{current={...current,...row};await db.query('UPDATE jobs SET status=$1,error=$2 WHERE id=$3',[row.status,row.error,row.id]);return row},
    update:async(w,p)=>{const result=await db.query('UPDATE jobs SET status=$1,error=$2 WHERE id=$3 AND "userId"=$4 AND status=$5 RETURNING id',[p.status,p.error??null,w.id,w.userId,w.status]);
      if(result.rows.length) current={...current,...p};return {affected:result.rows.length};}};
  const service=new MemeService({},{},repo,{fetchImage:async()=>({contentType:'image/png',buffer:Buffer.alloc(size)})},{manager});
  service.storageDir=directory;service.logger={warn(){},error(){}};
  service.resultFileName=(task,ext)=>`result-${task}.${ext}`;
  service.sidecar={uploadImage:async()=> 'fixture-input',generate:async()=> 'fixture-job',fetchImage:async()=>({contentType:'image/png',buffer:Buffer.alloc(size)})};
  process.env.MEME_STORAGE_LEDGER='enabled';t.after(()=>delete process.env.MEME_STORAGE_LEDGER);
  const filename=`result-${id}.png`;
  await service.runGeneration(id);
  let row=(await db.query('SELECT status,"fileName" FROM jobs WHERE id=$1',[id])).rows[0];
  assert.equal(row.status,'succeeded');assert.equal(row.fileName,filename);
  assert.equal((await fs.stat(join(directory,filename))).size,size);
  const events=(await db.query('SELECT state FROM resource_events WHERE owner_id=$1 AND operation_id=$2 ORDER BY seq',[owner,operation])).rows;
  assert.deepEqual(events,[{state:'reserved'},{state:'settled'}]);
  // A stale second processor must not alter the successful row or double-settle.
  await service.runGeneration(id);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events WHERE owner_id=$1 AND operation_id=$2',[owner,operation])).rows[0].n,2);
});
