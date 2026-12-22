const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const {ResourceAdminController}=require('./src/resources/resource-admin.controller');
const {reviewMemeStorage}=require('./src/resources/storage-review');
const prefix=process.env.CDZL_PG_FIXTURE;
test('administrator can re-register one safe orphan atomically without double charging',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  for(const name of ['ledger','budget-admin','budget-period','ledger-integrity','resource-admin-actions'])
    await db.exec(await fs.readFile(join(__dirname,'src/resources',name+'.sql'),'utf8'));
  await db.exec(`CREATE TABLE users(id uuid PRIMARY KEY);
    CREATE TABLE meme_assets(id uuid PRIMARY KEY,"userId" uuid,"fileName" text,"originalName" text,mimeType text,"sizeBytes" bigint);
    CREATE TABLE meme_generations(id uuid PRIMARY KEY,"userId" uuid,"fileName" text,"sizeBytes" bigint,status text)`);
  const owner=randomUUID(),actor=randomUUID(),stranger=randomUUID();
  await db.query('INSERT INTO users VALUES($1),($2),($3)',[owner,actor,stranger]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity) VALUES($1,'storage_bytes',100)`,[owner]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity) VALUES($1,'storage_bytes',100)`,[actor]);
  await db.query(`INSERT INTO resource_budgets(owner_id,resource,capacity) VALUES($1,'storage_bytes',100)`,[stranger]);
  const directory=await fs.mkdtemp(join(prefix,'recover-'));
  process.env.MEME_STORAGE_DIR=directory;t.after(()=>delete process.env.MEME_STORAGE_DIR);
  const name='asset-01234567-89ab-cdef-0123-456789abcdef.png';
  const file=Buffer.alloc(17,'fixture');await fs.writeFile(join(directory,name),file);
  const manager=conn=>({getRepository:entity=>({
    existsBy:async()=>true,
    findOne:async({where})=>entity.name==='User' ?
      ((await conn.query('SELECT * FROM users WHERE id=$1',[where.id])).rows[0]??null) :
      (await conn.query('SELECT * FROM meme_assets WHERE "userId"=$1 AND "fileName"=$2',[where.userId,where.fileName])).rows[0]??null,
    create:row=>row,
    save:async row=>{const id=randomUUID();await conn.query('INSERT INTO meme_assets VALUES($1,$2,$3,$4,$5,$6)',
      [id,row.userId,row.fileName,row.originalName,row.mimeType,row.sizeBytes]);return {...row,id}},
  }),query:async(sql,args)=>(await conn.query(sql,args)).rows,
  transaction:(_,run)=>conn.transaction(tx=>run(manager(tx))) });
  const controller=new ResourceAdminController(manager(db));
  const scanReq={user:{id:actor,role:'admin'}};
  assert.deepEqual(await controller.storageOrphans(scanReq),{count:1,items:[{name,sizeBytes:file.length}]});
  await assert.rejects(controller.recoverMemeAsset({user:{id:stranger,role:'admin'}},randomUUID(),{fileName:name,sizeBytes:file.length}),{status:404});
  await assert.rejects(controller.recoverMemeAsset({user:{id:actor,role:'admin'}},owner,{fileName:name,sizeBytes:file.length+1}),{status:409});
  const request={user:{id:actor,role:'admin'}};
  const recovered=await controller.recoverMemeAsset(request,owner,{fileName:name,sizeBytes:file.length});
  assert.equal(recovered.changed,true);
  assert.equal((await db.query('SELECT mimetype FROM meme_assets WHERE "fileName"=$1',[name])).rows[0].mimetype,'image/png');
  const repeated=await controller.recoverMemeAsset(request,owner,{fileName:name,sizeBytes:file.length});
  assert.equal(repeated.changed,false);assert.equal(repeated.id,recovered.id);
  assert.deepEqual(await controller.storageOrphans(scanReq),{count:0,items:[]});
  const report=await reviewMemeStorage(manager(db),owner);
  assert.equal(report.unmeteredFiles,'0');assert.equal(report.settledBytes,'17');assert.equal(report.conflicts,'0');
  const actions=(await db.query('SELECT actor_id,operation_id FROM resource_admin_actions')).rows;
  assert.deepEqual(actions,[{actor_id:actor,operation_id:`recover:${name}`}]);
  assert.equal((await db.query('SELECT count(*)::int AS n FROM resource_events')).rows[0].n,2);
});
