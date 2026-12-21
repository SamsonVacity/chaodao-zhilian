// Temporary in-memory PostgreSQL only. Uses signed JWTs, not the application login controller.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,randomBytes}=require('node:crypto');
const {JwtService}=require('@nestjs/jwt');
const {AccountActivity}=require('./src/auth/account-activity');
const {JwtStrategy}=require('./src/auth/strategies/jwt.strategy');
const {Controller,Get,Req,Module,UseGuards}=require('@nestjs/common');
const {AuthGuard}=require('@nestjs/passport');
const {NestFactory}=require('@nestjs/core');
const prefix=process.env.CDZL_PG_FIXTURE;
test('signed HTTP checks and SQL rotation agree before and after revocation',{skip:!prefix,timeout:15000},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');
  t.after(()=>db.close());
  await db.exec(`CREATE TABLE account_browser_sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL,
    family_id uuid UNIQUE, expires_at timestamptz NOT NULL, revoked_at timestamptz,
    last_seen_at timestamptz DEFAULT now(),browser text,os text,ip inet)`);
  const port=q=>({query:async(sql,args)=>(await q.query(sql,args)).rows});
  const storage={...port(db),transaction:fn=>db.transaction(tx=>fn(port(tx)))};
  const activity=new AccountActivity(storage);
  const secret=randomBytes(48).toString('hex');
  const jwt=new JwtService({secret});
  const actor=randomUUID(),peer=randomUUID(),sid=randomUUID(),other=randomUUID();
  const strategy=new JwtStrategy({get:()=>secret},{findById:async id=>({id,role:'user',isActive:true})},{isFamilyRevoked:()=>false},activity);
  class Probe{current(req){return {id:req.user.id}}}
  Controller('current')(Probe);UseGuards(AuthGuard('jwt'))(Probe);
  Get()(Probe.prototype,'current',Object.getOwnPropertyDescriptor(Probe.prototype,'current'));
  Req()(Probe.prototype,'current',0);
  class Fixture{}
  Module({controllers:[Probe],providers:[{provide:JwtStrategy,useValue:strategy}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());await app.listen(0,'127.0.0.1');
  const url=(await app.getUrl())+'/current';
  const sign=(sub,family)=>jwt.sign({sub,sid:family,tokenUse:'access',jti:randomUUID()},{expiresIn:120});
  const check=async(token,status)=>{
    const response=await fetch(url,{headers:{Authorization:'Bearer '+token},redirect:'error'});
    await response.arrayBuffer();assert.equal(response.status,status);
  };
  const expires=new Date(Date.now()+3600000);
  await activity.start(actor,sid,expires);await activity.start(peer,other,expires);
  const original=sign(actor,sid),independent=sign(peer,other);
  await check(original,200);
  assert.equal(await activity.renew(actor,sid,new Date(Date.now()+7200000)),true);
  const rotated=sign(actor,sid);await check(rotated,200);
  await storage.transaction(tx=>AccountActivity.revokeAll(tx,actor));
  await check(original,401);await check(rotated,401);await check(independent,200);
  assert.equal(await activity.renew(actor,sid,expires),false);
  const fresh=randomUUID();await activity.start(actor,fresh,expires);
  await check(sign(actor,fresh),200);await check(rotated,401);
  await check(sign(actor,undefined),401);
});
