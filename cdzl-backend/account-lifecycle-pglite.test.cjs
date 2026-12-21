// Isolated engine only. Adapter implements the small repository surface used by updateStatus.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {AccountActivity}=require('./src/auth/account-activity');
const {UsersService}=require('./src/users/users.service');
const prefix=process.env.CDZL_PG_FIXTURE;

test('PostgreSQL rollback keeps both account and sessions active if revocation fails',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE fixture_accounts(id uuid PRIMARY KEY, role text, active boolean);
    CREATE TABLE account_browser_sessions(id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES fixture_accounts(id),
      family_id uuid UNIQUE, expires_at timestamptz, revoked_at timestamptz, browser text, os text, ip inet,
      CONSTRAINT simulate_write_failure CHECK (revoked_at IS NULL));`);
  const query=conn=>async(sql,args)=>(await conn.query(sql,args)).rows;
  const activity=new AccountActivity({query:query(db),transaction:run=>db.transaction(tx=>run({query:query(tx)}))});
  const [alice,bob,a,b]=Array.from({length:4},()=>randomUUID());
  for(const [id,sid] of [[alice,a],[bob,b]]){
    await db.query(`INSERT INTO fixture_accounts VALUES ($1,'admin',true)`,[id]);
    await activity.start(id,sid,new Date(Date.now()+3600000));
  }
  const users=new UsersService({manager:{transaction:(mode,run)=>db.transaction(async tx=>{
    assert.equal(mode,'READ COMMITTED');
    const sql=query(tx);
    const repo={query:sql,
      createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},
        getMany:()=>sql(`SELECT id FROM fixture_accounts WHERE active AND role='admin' ORDER BY id FOR UPDATE`)}),
      findOne:async({where,lock})=>{
        assert.equal(lock.mode,'pessimistic_write');
        return (await sql('SELECT id,role,active AS "isActive" FROM fixture_accounts WHERE id=$1 FOR UPDATE',[where.id]))[0];
      },
      count:async()=> (await sql(`SELECT count(*)::int AS n FROM fixture_accounts WHERE active AND role='admin'`))[0].n,
      save:async row=>{await sql('UPDATE fixture_accounts SET active=$1 WHERE id=$2',[row.isActive,row.id]);return row},
    };
    return run({getRepository:()=>repo});
  })}},{});
  const enabled=async id=>(await db.query('SELECT active FROM fixture_accounts WHERE id=$1',[id])).rows[0].active;
  await assert.rejects(users.updateStatus(alice,false),/simulate_write_failure/);
  assert.equal(await enabled(alice),true);
  assert.equal(await activity.state(alice,a),'active');
  await db.exec('ALTER TABLE account_browser_sessions DROP CONSTRAINT simulate_write_failure');
  await users.updateStatus(alice,false);
  assert.equal(await enabled(alice),false);
  assert.equal(await activity.state(alice,a),'inactive');
  await assert.rejects(users.updateStatus(bob,false),{status:409});
  assert.equal(await enabled(bob),true);
  assert.equal(await activity.state(bob,b),'active');
  await users.updateStatus(alice,true);
  assert.equal(await enabled(alice),true);
  assert.equal(await activity.state(alice,a),'inactive');
});
