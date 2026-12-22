// Temporary PostgreSQL engine only; the controller runs its real SQL against it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {ActivityController}=require('./src/audit/activity.controller');
const prefix=process.env.CDZL_PG_FIXTURE;

test('activity anomalies flag failed logins, denials and quota attempts from the audit log',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(`CREATE TABLE users (id uuid PRIMARY KEY, username varchar(50) NOT NULL);
    CREATE TABLE audit_logs (id uuid PRIMARY KEY, "userId" uuid, action varchar(50), status varchar(20),
      "statusCode" int, path varchar(300), "createdAt" timestamptz NOT NULL DEFAULT now());`);

  const alice=randomUUID(),bob=randomUUID(),carol=randomUUID(),dave=randomUUID(),eve=randomUUID();
  for(const [id,name] of [[alice,'alice'],[bob,'bob'],[carol,'carol'],[dave,'dave'],[eve,'eve']]) {
    await db.query(`INSERT INTO users(id,username) VALUES($1,$2)`,[id,name]);
  }
  const log=async(userId,action,status,statusCode,path,minutesAgo)=>db.query(
    `INSERT INTO audit_logs(id,"userId",action,status,"statusCode",path,"createdAt")
     VALUES($1,$2,$3,$4,$5,$6,now() - interval '1 minute' * $7)`,
    [randomUUID(),userId,action,status,statusCode,path,minutesAgo]);

  // alice：1 小时内6 次失败登录（另有1 次30 小时前的，不应计入24 小时窗口以外的统计）
  for(let i=0;i<6;i+=1) await log(alice,'login','failure',401,'/api/v1/auth/login',10);
  await log(alice,'login','failure',401,'/api/v1/auth/login',60*30);
  // bob：12 次普通访问被拒 → 频繁访问被拒
  for(let i=0;i<12;i+=1) await log(bob,null,'failure',403,'/api/v1/users/1',20);
  // carol：3 次资源路径上的403 → 疑似超额尝试（同时低于访问被拒的阈值）
  for(let i=0;i<3;i+=1) await log(carol,null,'failure',403,'/api/v1/memes/generations',30);
  // dave：正常操作，不应出现在任何规则里
  await log(dave,'login','success',200,'/api/v1/auth/login',5);
  // eve：5 次失败登录都在2 小时前，缩短窗口后应当消失
  for(let i=0;i<5;i+=1) await log(eve,'login','failure',401,'/api/v1/auth/login',120);

  const controller=new ActivityController({query:async(sql,args)=>(await db.query(sql,args)).rows});
  const result=await controller.anomalies();
  assert.equal(result.windowHours,24);
  assert.deepEqual(result.rules.map(r=>[r.key,r.threshold]),[
    ['loginFailures',5],['accessDenied',10],['quotaDenied',3]]);

  const byKey=Object.fromEntries(result.rules.map(rule=>[rule.key,rule.rows]));
  assert.deepEqual(byKey.loginFailures.map(r=>[r.username,r.events]),[['alice',6],['eve',5]]);
  assert.deepEqual(byKey.accessDenied.map(r=>[r.username,r.events]),[['bob',12]]);
  // carol 的3 次资源路径403 不够「访问被拒」的10 次阈值，但够「超额尝试」的3 次
  assert.deepEqual(byKey.quotaDenied.map(r=>[r.username,r.events]),[['carol',3]]);
  assert.ok(result.rules.every(rule=>!rule.rows.some(r=>r.username==='dave')));

  const narrow=await controller.anomalies('1');
  assert.equal(narrow.windowHours,1);
  const narrowLogin=narrow.rules.find(rule=>rule.key==='loginFailures').rows;
  assert.deepEqual(narrowLogin.map(r=>r.username),['alice'],'eve 的记录在1 小时窗口外，应当被排除');
});
