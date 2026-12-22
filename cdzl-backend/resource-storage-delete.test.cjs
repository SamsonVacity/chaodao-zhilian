const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;
test('private asset deletion refunds once and restores bytes on transaction failure',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','ledger-integrity'])await db.exec(await fs.readFile(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  const owner=randomUUID(),other=randomUUID(),id=randomUUID(),file=`asset-${randomUUID()}.png`,bytes=9;
  await db.exec('CREATE TABLE assets(id uuid PRIMARY KEY,"userId" uuid,"fileName" text,"sizeBytes" bigint)');
  await db.exec('ALTER TABLE resource_events DROP CONSTRAINT resource_events_state_check');
  await db.exec(readFileSync(join(__dirname,'src/resources/ledger-integrity.sql'),'utf8'));
  await db.query(`INSERT INTO resource_budgets VALUES ($1,'storage_bytes',20),($2,'storage_bytes',20)`,[owner,other]);
  await db.query('INSERT INTO assets VALUES ($1,$2,$3,$4)',[id,owner,file,bytes]);
  const port=conn=>({query:async(sql,args)=>(await conn.query(sql,args)).rows,getRepository:()=>({
    findOne:async({where})=>(await conn.query('SELECT * FROM assets WHERE id=$1 AND "userId"=$2 FOR UPDATE',[where.id,where.userId])).rows[0],
    delete:async where=>({affected:(await conn.query('DELETE FROM assets WHERE id=$1 AND "userId"=$2 RETURNING id',[where.id,where.userId])).rows.length}),
  })});
  const manager={transaction:(_,run)=>db.transaction(tx=>run(port(tx)))};
  const service=new MemeService({},manager,{}, {},manager,manager);
  service.storageDir=await fs.mkdtemp(join(prefix,'assets-'));
  service.logger={warn(){},error(){}};
  await fs.writeFile(join(service.storageDir,file),Buffer.alloc(bytes));
  process.env.MEME_STORAGE_LEDGER='enabled';t.after(()=>{delete process.env.MEME_STORAGE_LEDGER});
  const insert=async tx=>{const q=port(tx);await q.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'storage_bytes',$2,'reserved',$3,$3)`,[owner,`asset:${file}`,bytes]);
    await q.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta)
    VALUES ($1,'storage_bytes',$2,'settled',$3,0)`,[owner,`asset:${file}`,bytes]);};
  await db.transaction(async tx=>{
    const q=port(tx);
    await q.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta) VALUES ($1,'storage_bytes',$2,'reserved',$3,$3)`,[owner,`asset:${file}`,bytes]);
    await q.query(`INSERT INTO resource_events(owner_id,resource,operation_id,state,units,delta) VALUES ($1,'storage_bytes',$2,'settled',$3,0)`,[owner,`asset:${file}`,bytes]);
  });
  await assert.rejects(service.deleteAsset(other,id),e=>e.status===404, 'foreign owner cannot see source asset');
  const realResourceDb=service.resourceDb;
  service.resourceDb={transaction:async(isolation,run)=>db.transaction(async tx=>{
    const wrapped={...port(tx),getRepository:port(tx).getRepository};
    const result=await run({...wrapped,query:async(sql,args)=>{if(sql.includes('INSERT INTO resource_events'))throw Error('fixture rollback');return wrapped.query(sql,args)}});
    return result;
  })};
  await assert.rejects(service.deleteAsset(owner,id),/fixture rollback/, 'failed refund aborts the database transaction');
  assert.equal((await db.query('SELECT count(*)::int AS n FROM assets')).rows[0].n,1);
  assert.equal((await fs.stat(join(service.storageDir,file))).size,bytes);
  service.resourceDb=realResourceDb;
  assert.deepEqual(await service.deleteAsset(owner,id),{deleted:true,releasedBytes:bytes}, 'owner can delete and refund a settled source');
  assert.deepEqual(await service.deleteAsset(owner,id),{deleted:true,releasedBytes:bytes});
  assert.equal(await fs.stat(join(service.storageDir,file)).then(()=>true,()=>false),false);
  const usage=(await db.query(`SELECT sum(delta)::int AS n,count(*)::int AS events FROM resource_events WHERE owner_id=$1`,[owner])).rows[0];
  assert.deepEqual(usage,{n:0,events:3});
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events WHERE owner_id=$1',[other])).rows[0].n,0);
});
