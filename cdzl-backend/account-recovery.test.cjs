const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {AccountRecoveryService}=require('./src/auth/account-recovery.service');
const {hashPassword,verifyPassword}=require('./src/auth/password-utils');
const prefix=process.env.CDZL_PG_FIXTURE;

const TOKEN=/token=([0-9a-f]{64})/;
const tokenOf=text=>{const match=TOKEN.exec(text);assert.ok(match,'信里必须带一次性令牌');return match[1];};

test('account recovery issues single-use tokens through the synthetic outbox',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/auth/account-recovery.sql'),'utf8'));
  await db.exec(`CREATE TABLE users (id uuid PRIMARY KEY, email varchar(255), password varchar(255) NOT NULL,
    "isActive" boolean NOT NULL DEFAULT true, "deletedAt" timestamptz, "refreshToken" text);
    CREATE TABLE account_browser_sessions (id serial PRIMARY KEY, user_id uuid NOT NULL, revoked_at timestamptz);`);
  const service=new AccountRecoveryService({query:async(sql,args)=>(await db.query(sql,args)).rows});

  const alice=randomUUID(),bob=randomUUID();
  await db.query(`INSERT INTO users(id,email,password) VALUES ($1,'alice@example.com',$2),($3,NULL,$4)`,
    [alice,hashPassword('old-password-1'),bob,hashPassword('old-password-2')]);
  const outbox=async purpose=>(await db.query(
    `SELECT recipient,body FROM mail_outbox WHERE purpose=$1 ORDER BY created_at`,[purpose])).rows;

  // 未知邮箱也返回成功，且不产生任何信件——否则这个接口就成了账号枚举工具
  assert.deepEqual(await service.requestPasswordReset('nobody@example.com'),{sent:true});
  assert.equal((await db.query('SELECT count(*)::int AS n FROM mail_outbox')).rows[0].n,0);
  await assert.rejects(service.requestPasswordReset('not-an-email'),/邮箱/);

  await service.requestPasswordReset('ALICE@example.com');
  const first=await outbox('password_reset');
  assert.equal(first.length,1);
  assert.equal(first[0].recipient,'alice@example.com','收件箱地址要归一化');
  const oldToken=tokenOf(first[0].body);

  // 库里只存哈希：表里不应该出现明文令牌
  const stored=(await db.query('SELECT token_hash FROM auth_tokens')).rows;
  assert.equal(stored.length,1);
  assert.ok(!stored[0].token_hash.includes(oldToken));

  // 重复申请会让旧链接失效（后一封生效）
  await service.requestPasswordReset('alice@example.com');
  await assert.rejects(service.resetPassword(oldToken,'BrandNewPassw0rd'),/无效或已过期/);
  const latest=tokenOf((await outbox('password_reset')).slice(-1)[0].body);

  // 会话与续期令牌必须一起失效
  await db.query(`INSERT INTO account_browser_sessions(user_id) VALUES ($1),($1)`,[alice]);
  await db.query(`UPDATE users SET "refreshToken"='old-refresh' WHERE id=$1`,[alice]);
  const receipt=await service.resetPassword(latest,'BrandNewPassw0rd');
  assert.match(receipt.message,/已重置/);
  const after=(await db.query(`SELECT password,"refreshToken" FROM users WHERE id=$1`,[alice])).rows[0];
  assert.ok(verifyPassword('BrandNewPassw0rd',after.password),'密码应被真正改写');
  assert.equal(after.refreshToken,null);
  assert.equal((await db.query(`SELECT count(*)::int AS n FROM account_browser_sessions
    WHERE user_id=$1 AND revoked_at IS NOT NULL`,[alice])).rows[0].n,2);

  // 用过即废：同一枚令牌不能再用
  await assert.rejects(service.resetPassword(latest,'BrandNewPassw0rd2'),/无效或已过期/);
  // 别人的账号不受影响
  assert.ok(verifyPassword('old-password-2',
    (await db.query(`SELECT password FROM users WHERE id=$1`,[bob])).rows[0].password));

  // 邮箱验证
  await assert.rejects(service.sendEmailVerification(bob),/没有邮箱/);
  await service.sendEmailVerification(alice);
  const verifyMail=await outbox('email_verify');
  assert.equal(verifyMail.length,1);
  assert.equal(verifyMail[0].recipient,'alice@example.com');
  const verifyToken=tokenOf(verifyMail[0].body);
  assert.deepEqual(await service.emailStatus(alice),{email:'alice@example.com',verified:false});
  await assert.rejects(service.verifyEmail(bob,verifyToken),/无效或已过期/,'别人的令牌不能用也不能烧掉');
  assert.deepEqual(await service.emailStatus(alice),{email:'alice@example.com',verified:false});
  assert.equal((await service.verifyEmail(alice,verifyToken)).message,'邮箱已验证');
  assert.deepEqual(await service.emailStatus(alice),{email:'alice@example.com',verified:true});
  await assert.rejects(service.verifyEmail(alice,verifyToken),/无效或已过期/);
  assert.deepEqual(await service.emailStatus(bob),{email:null,verified:false});
});
