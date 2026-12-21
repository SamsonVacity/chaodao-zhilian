// Windows only: use a fresh temporary prefix containing @embedded-postgres/windows-x64@16.16.0-beta.19.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {join}=require('node:path');
const fs=require('node:fs');
const {spawn,spawnSync}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const {DataSource,getMetadataArgsStorage}=require('typeorm');
const {User}=require('./src/users/entities/user.entity');
const {UsersService}=require('./src/users/users.service');
const {AccountActivity}=require('./src/auth/account-activity');
const root=process.env.CDZL_PG_FIXTURE;
test('native PostgreSQL: actual TypeORM user mapping, parallel demotions and device state',{skip:!root,timeout:60000},async t=>{
  const bin=join(root,'node_modules','@embedded-postgres','windows-x64','native','bin');
  const data=fs.mkdtempSync(join(root,'orm-'));
  const user='fixture_'+randomBytes(8).toString('hex');
  const password=randomBytes(32).toString('hex');
  const win=process.env.SystemRoot;
  const env={SystemRoot:win,WINDIR:win,ComSpec:join(win,'System32','cmd.exe'),PATH:`${bin};${win}\\System32`,TEMP:root,TMP:root,LC_ALL:'C'};
  const pw=join(root,user+'.tmp');
  fs.writeFileSync(pw,password+'\n',{flag:'wx',mode:0o600});
  try {
    const init=spawnSync(join(bin,'initdb.exe'),['-D',data,'-U',user,'--pwfile='+pw,'--auth=scram-sha-256','--no-locale','-E','UTF8','--no-sync'],{env,timeout:25000});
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
  const entities=getMetadataArgsStorage().tables.map(t=>t.target);
  for(let i=0;i<2;i++){
    const db=new DataSource({type:'postgres',host:'127.0.0.1',port,username:user,password,database:'postgres',ssl:false,entities,synchronize:false,installExtensions:false,extra:{max:1,statement_timeout:6000}});
    pools.push(db);await db.initialize();
    const [info]=await db.query('SELECT current_user AS name, current_setting(\'data_directory\') AS dir');
    assert.equal(info.name,user);assert.equal(fs.realpathSync(info.dir),fs.realpathSync(data));
  }
  const [db,other]=pools;
  assert.notEqual((await db.query('SELECT pg_backend_pid() AS pid'))[0].pid,(await other.query('SELECT pg_backend_pid() AS pid'))[0].pid);
  await db.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  await db.synchronize();
  await db.query('CREATE TABLE account_browser_sessions (id uuid PRIMARY KEY,user_id uuid NOT NULL,family_id uuid UNIQUE,expires_at timestamptz,revoked_at timestamptz,browser text,os text,ip inet)');
  const repo=db.getRepository(User),activity=new AccountActivity(db);
  const ids=[randomUUID(),randomUUID()],families=[randomUUID(),randomUUID()];
  for(const [i,id] of ids.entries()){
    await repo.insert({id,username:'fixture'+i,password:'disabled-fixture',role:'admin',isActive:true});
    await activity.start(id,families[i],new Date(Date.now()+3600000));
  }
  const changes=await Promise.allSettled(pools.map((conn,i)=>new UsersService(conn.getRepository(User),{}).updateRole(ids[i],'user')));
  for(const change of changes)if(change.status==='rejected'&&change.reason.status!==409)throw change.reason;
  assert.equal(changes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(await repo.countBy({role:'admin',isActive:true}),1);
  for(const [i,id] of ids.entries()){
    const row=await repo.findOneByOrFail({id});
    assert.equal(await activity.state(id,families[i]),row.role==='admin'?'active':'inactive');
  }
});
