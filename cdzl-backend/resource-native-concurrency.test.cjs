// Windows: set CDZL_NATIVE_FIXTURE to a fresh temporary npm prefix with
// @embedded-postgres/windows-x64@16.16.0-beta.19. Never uses a configured database URL.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {join}=require('node:path');
const fs=require('node:fs');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const {DataSource}=require('typeorm');
const {admitResourceTask}=require('./src/resources/admission');
const {finishResourceTask}=require('./src/resources/completion');
const root=process.env.CDZL_NATIVE_FIXTURE;
test('two PostgreSQL workers share the last generation unit and one terminal transition',{skip:!root,timeout:60000},async t=>{
  const bin=join(root,'node_modules','@embedded-postgres','windows-x64','native','bin');
  const data=fs.mkdtempSync(join(root,'ledger-'));
  const username='fixture_'+randomBytes(8).toString('hex');
  const password=randomBytes(32).toString('hex');
  const win=process.env.SystemRoot;
  const env={SystemRoot:win,WINDIR:win,ComSpec:join(win,'System32','cmd.exe'),PATH:`${bin};${win}\\System32`,TEMP:root,TMP:root,LC_ALL:'C'};
  const pw=join(root,username+'.tmp');
  fs.writeFileSync(pw,password+'\n',{flag:'wx',mode:0o600});
  try {
    const init=spawnSync(join(bin,'initdb.exe'),['-D',data,'-U',username,'--pwfile='+pw,'--auth=scram-sha-256','--no-locale','-E','UTF8','--no-sync'],{env,timeout:25000});
    assert.equal(init.status,0,'temporary initdb failed');
  } finally {fs.unlinkSync(pw)}
  const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const pg=spawn(join(bin,'postgres.exe'),['-D',data,'-h','127.0.0.1','-p',String(port),'-c','lc_messages=C'],{env,stdio:['ignore','ignore','pipe']});
  const pools=[];
  t.after(async()=>{
    await Promise.allSettled(pools.filter(db=>db.isInitialized).map(db=>db.destroy()));
    if(pg.exitCode===null && pg.pid){
      const exit=once(pg,'exit');
      const stop=spawnSync(join(bin,'pg_ctl.exe'),['-D',data,'-m','fast','-w','-t','5','stop'],{env,timeout:7000});
      if(stop.status!==0 && pg.exitCode===null)pg.kill();
      await exit;
    }
  });
  await new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(Error('startup timeout')),12000);
    pg.once('error',reject);pg.once('exit',()=>{clearTimeout(timer);reject(Error('temporary server stopped'))});
    let log='';pg.stderr.on('data',chunk=>{log=(log+chunk).slice(-2048);if(log.includes('ready to accept connections')){clearTimeout(timer);resolve()}});
  });
  for(let i=0;i<2;i++){
    const db=new DataSource({type:'postgres',host:'127.0.0.1',port,username,password,database:'postgres',ssl:false,synchronize:false,installExtensions:false,extra:{max:1,statement_timeout:6000}});
    pools.push(db);await db.initialize();
    const [info]=await db.query(`SELECT current_user AS name,current_setting('data_directory') AS dir`);
    assert.equal(info.name,username);assert.equal(fs.realpathSync(info.dir),fs.realpathSync(data));
  }
  const [db,other]=pools;
  assert.notEqual((await db.query('SELECT pg_backend_pid() AS pid'))[0].pid,(await other.query('SELECT pg_backend_pid() AS pid'))[0].pid);
  await db.query(fs.readFileSync(join(__dirname,'src/resources/ledger.sql'),'utf8'));
  await db.query(`CREATE TABLE fixture_jobs(id uuid PRIMARY KEY, owner uuid, status text DEFAULT 'queued')`);
  const owner=randomUUID(),resource='meme_generation';
  await db.query('INSERT INTO resource_budgets VALUES ($1,$2,1)',[owner,resource]);
  const keys=pools.map(()=>({owner,resource,operation:randomUUID()}));
  const enter=(pool,key)=>admitResourceTask(pool.manager,key,1,async tx=>{
    await tx.query('INSERT INTO fixture_jobs(id,owner) VALUES ($1,$2)',[key.operation,owner]);
    return key;
  });
  const outcomes=await Promise.allSettled(pools.map((pool,i)=>enter(pool,keys[i])));
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.find(r=>r.status==='rejected').reason.status,403);
  const winner=outcomes.find(r=>r.status==='fulfilled').value.task;
  const finish=pool=>finishResourceTask(pool.manager,winner,{state:'released',units:0},async tx=>{
    const [,affected]=await tx.query(`UPDATE fixture_jobs SET status='failed' WHERE owner=$1 AND id=$2 AND status='queued'`,[owner,winner.operation]);
    return affected;
  });
  assert.deepEqual((await Promise.all(pools.map(finish))).sort(),[false,true]);
  const retry=keys.find(k=>k.operation!==winner.operation);
  const replay=await Promise.all(pools.map(pool=>enter(pool,retry)));
  assert.deepEqual(replay.map(r=>r.created).sort(),[false,true]);
  assert.deepEqual(await db.query(`SELECT sum(delta)::int AS used,count(*)::int AS events,
    (SELECT count(*)::int FROM fixture_jobs) AS jobs FROM resource_events`),[{used:1,events:3,jobs:2}]);
});
