// Set CDZL_PG_FIXTURE to a temporary npm prefix containing @electric-sql/pglite@0.3.14.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {join}=require('node:path');
const {readFile}=require('node:fs/promises');
const {MemeController}=require('./src/meme/meme.controller');
const {MemeService}=require('./src/meme/meme.service');
const prefix=process.env.CDZL_PG_FIXTURE;

test('isolated PostgreSQL: account preferences survive schema replay and failed transaction', {skip:!prefix}, async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  const sql=await readFile(join(__dirname,'meme-loop-preference.sql'),'utf8');
  const client=(conn=db)=>new MemeController(new MemeService({}, {}, {
    query:async(statement,values)=>(await conn.query(statement,values)).rows,
  },{}));
  const alice={user:{id:'fixture-alice'}},bob={user:{id:'fixture-bob'}};
  await assert.rejects(client().loopPreference(alice),{status:503});
  await db.exec(sql);
  assert.deepEqual(await client().loopPreference(alice),{loopGif:null});
  await client().saveLoopPreference(alice,{loopGif:false});
  await client().saveLoopPreference(bob,{loopGif:true});
  await db.exec(sql);
  assert.deepEqual(await client().loopPreference(alice),{loopGif:false});
  await assert.rejects(db.transaction(async tx=>{
    await client(tx).saveLoopPreference(alice,{loopGif:true});
    assert.deepEqual(await client(tx).loopPreference(alice),{loopGif:true});
    throw Error('fixture rollback');
  }),/fixture rollback/);
  assert.deepEqual(await client().loopPreference(alice),{loopGif:false});
  assert.deepEqual(await client().loopPreference(bob),{loopGif:true});
  await client().saveLoopPreference(bob,{loopGif:false});
  assert.deepEqual(await client().loopPreference(bob),{loopGif:false});
  assert.equal((await db.query('SELECT count(*)::int AS n FROM meme_loop_preferences')).rows[0].n,2);
});
