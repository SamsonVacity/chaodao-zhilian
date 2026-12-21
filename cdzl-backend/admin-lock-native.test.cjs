// Opt-in Windows fixture. CDZL_PG_FIXTURE is a temporary npm prefix, never a connection URL.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {join}=require('node:path');
const fs=require('node:fs');
const {spawnSync,spawn}=require('node:child_process');
const {once}=require('node:events');
const net=require('node:net');
const {Client}=require('pg');
const {UsersService}=require('./src/users/users.service');
const root=process.env.CDZL_PG_FIXTURE;
test('two PostgreSQL sessions serialize competing administrator demotions',{skip:!root,timeout:60000},async t=>{
  const bin=join(root,'node_modules','@embedded-postgres','windows-x64','native','bin');
  const data=fs.mkdtempSync(join(root,'cluster-'));
  const user='fixture_'+randomBytes(8).toString('hex');
  const password=randomBytes(32).toString('hex');
  const win=process.env.SystemRoot;
  const env={SystemRoot:win,WINDIR:win,ComSpec:join(win,'System32','cmd.exe'),PATH:`${bin};${win}\\System32`,TEMP:root,TMP:root,LC_ALL:'C'};
  const pwfile=join(data,'..',user+'.tmp');
  fs.writeFileSync(pwfile,password+'\n',{flag:'wx',mode:0o600});
  let init;
  try {init=spawnSync(join(bin,'initdb.exe'),['-D',data,'-U',user,'--pwfile='+pwfile,'--auth=scram-sha-256','--no-locale','-E','UTF8','--no-sync'],{env,encoding:'utf8',timeout:25000});}
  finally {fs.unlinkSync(pwfile);}
  if(init.status!==0)throw Error(`initdb exit ${init.status}: ${init.error?.code||init.stderr?.slice(-350)||init.stdout?.slice(-350)}`);
  const probe=net.createServer();probe.listen(0,'127.0.0.1');await once(probe,'listening');
  const port=probe.address().port;await new Promise(resolve=>probe.close(resolve));
  const pg=spawn(join(bin,'postgres.exe'),['-D',data,'-h','127.0.0.1','-p',String(port),'-c','lc_messages=C'],{env,stdio:['ignore','ignore','pipe']});
  const clients=[];
  t.after(async()=>{
    await Promise.allSettled(clients.map(c=>c.end()));
    if(pg.exitCode===null && pg.pid){
      const exit=once(pg,'exit');
      const stop=spawnSync(join(bin,'pg_ctl.exe'),['-D',data,'-m','fast','-w','-t','5','stop'],{env,timeout:7000});
      if(stop.status!==0 && pg.exitCode===null)pg.kill();
      await exit;
    }
  });
  await new Promise((resolve,reject)=>{let text='';const timer=setTimeout(()=>reject(Error('startup timeout')),12000);pg.once('error',reject);pg.once('exit',()=>{clearTimeout(timer);reject(Error(text.slice(-350)))});pg.stderr.on('data',chunk=>{text+=chunk;if(text.includes('ready to accept connections')){clearTimeout(timer);resolve()}})});
  for(let i=0;i<2;i++){
    const c=new Client({host:'127.0.0.1',port,user,password,database:'postgres',ssl:false,connectionTimeoutMillis:3000,statement_timeout:5000});
    clients.push(c);await c.connect();
    assert.equal((await c.query('SELECT current_user AS name')).rows[0].name,user);
  }
  assert.notEqual(clients[0].processID,clients[1].processID);
  const [a,b]=[randomUUID(),randomUUID()];
  await clients[0].query('CREATE TABLE fixture_users (id uuid PRIMARY KEY, role text, active boolean); CREATE TABLE account_browser_sessions(user_id uuid, revoked_at timestamptz)');
  await clients[0].query(`INSERT INTO fixture_users VALUES ($1,'admin',true),($2,'admin',true)`,[a,b]);
  await clients[0].query('INSERT INTO account_browser_sessions VALUES ($1,NULL),($2,NULL)',[a,b]);
  let arrivals=0;
  const gate=Promise.withResolvers();
  const service=c=>new UsersService({manager:{transaction:async(mode,run)=>{
    assert.equal(mode,'READ COMMITTED');await c.query('BEGIN ISOLATION LEVEL READ COMMITTED');
    const tx={query:(sql,args)=>c.query(sql,args),createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(lock){assert.equal(lock,'pessimistic_write');return this},async getMany(){
      if(++arrivals===2)gate.resolve();await gate.promise;
      return c.query(`SELECT id FROM fixture_users WHERE active AND role='admin' ORDER BY id FOR UPDATE`);
    }}),
      findOne:async({where})=>(await c.query('SELECT id,role,active AS "isActive" FROM fixture_users WHERE id=$1 FOR UPDATE',[where.id])).rows[0],
      count:async()=>(await c.query(`SELECT count(*)::int AS n FROM fixture_users WHERE active AND role='admin'`)).rows[0].n,
      save:async row=>{await c.query('UPDATE fixture_users SET role=$1 WHERE id=$2',[row.role,row.id]);return row}};
    try{const result=await run({getRepository:()=>tx});await c.query('COMMIT');return result}catch(e){await c.query('ROLLBACK');throw e}
  }}},{});
  const outcomes=await Promise.allSettled(clients.map((c,i)=>service(c).updateRole([a,b][i],'user')));
  assert.equal(outcomes.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(outcomes.find(r=>r.status==='rejected').reason.status,409);
  const rows=(await clients[0].query('SELECT role,revoked_at IS NULL AS valid FROM fixture_users JOIN account_browser_sessions ON id=user_id ORDER BY role')).rows;
  assert.deepEqual(rows,[{role:'admin',valid:true},{role:'user',valid:false}]);
});
