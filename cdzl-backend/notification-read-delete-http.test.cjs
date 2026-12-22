// Temporary PostgreSQL engine only. Fixture repositories translate the application's
// calls into SQL so the assertions are about real rows, not call shapes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
require('reflect-metadata');
const {Module,UnauthorizedException}=require('@nestjs/common');
const {NestFactory,APP_GUARD}=require('@nestjs/core');
const {IsNull}=require('typeorm');
const {NotificationService}=require('./src/notifications/notification.service');
const {NotificationController}=require('./src/notifications/notification.controller');
const {NotificationGateway}=require('./src/notifications/notification.gateway');
const prefix=process.env.CDZL_PG_FIXTURE;

const COLUMNS=['id','userid','category','type','level','title','body','link','dedupekey','readat','createdat'];

/** TypeORM 的 where 片段 → PGlite 参数化 SQL；先抽参数再小写标识符。 */
function toSql(where, params={}) {
  const names=[];
  const withParams=String(where).replace(/:(\w+)/g,(_,name)=>{names.push(name);return `$${names.length}`;});
  const sql=withParams.replace(/\b(userId|readAt|dedupeKey|isRead|createdAt)\b/g,m=>m.toLowerCase());
  return {sql,args:names.map(name=>params[name])};
}

function fixtureRepo(db) {
  return {
    create: row => ({...row, id: randomUUID()}),
    async save(row) {
      await db.query(`INSERT INTO notifications (${COLUMNS.join(',')})
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())`,
        [row.id,row.userId,row.category,row.type,row.level,row.title,row.body,row.link,row.dedupeKey,row.readAt??null]);
      return row;
    },
    async findOne({where}) {
      const args=[];const conds=[];
      for(const [key,value] of Object.entries(where)) {
        const column=key.toLowerCase();
        if(value && typeof value==='object' && value._type==='isNull') {conds.push(`"${column}" IS NULL`);continue;}
        args.push(value);conds.push(`"${column}"=$${args.length}`);
      }
      const r=await db.query(`SELECT id,userid AS "userId",readat AS "readAt",
        dedupekey AS "dedupeKey",title FROM notifications
        WHERE ${conds.join(' AND ')} LIMIT 1`,args);
      return r.rows[0]??null;
    },
    async update(where,patch) {
      const r=await db.query(`UPDATE notifications SET readat=$1 WHERE id=$2 AND userid=$3 RETURNING id`,
        [patch.readAt,where.id,where.userId]);
      return {affected:r.rows.length};
    },
    async delete(where) {
      const r=await db.query(`DELETE FROM notifications WHERE id=$1 AND userid=$2 RETURNING id`,
        [where.id,where.userId]);
      return {affected:r.rows.length};
    },
    async count({where}) {
      const args=[];const conds=[];
      for(const [key,value] of Object.entries(where)) {
        const column=key.toLowerCase();
        if(value && typeof value==='object' && value._type==='isNull') {conds.push(`"${column}" IS NULL`);continue;}
        args.push(value);conds.push(`"${column}"=$${args.length}`);
      }
      const r=await db.query(`SELECT count(*)::int AS n FROM notifications WHERE ${conds.join(' AND ')}`,args);
      return r.rows[0].n;
    },
    createQueryBuilder() {
      const state={kind:'update',set:null,where:null,params:{}};
      const builder={
        update(){state.kind='update';return builder;},
        delete(){state.kind='delete';return builder;},
        from(){return builder;},
        set(values){state.set=values;return builder;},
        where(sql,params){state.where=sql;state.params=params||{};return builder;},
        andWhere(sql,params){state.where=state.where?`${state.where} AND ${sql}`:sql;
          state.params=Object.assign({},state.params,params||{});return builder;},
        async execute(){
          const {sql,args}=toSql(state.where,state.params);
          if(state.kind==='delete') {
            const r=await db.query(`DELETE FROM notifications WHERE ${sql} RETURNING id`,args);
            return {affected:r.rows.length};
          }
          const keys=Object.keys(state.set);
          const sets=keys.map((key,index)=>`${key.toLowerCase()}=$${index+1}`);
          // SET 与 WHERE 的占位符必须错开，否则两处 $1 会共用同一个值。
          const shifted=sql.replace(/\$(\d+)/g,(_,n)=>`$${Number(n)+keys.length}`);
          const r=await db.query(`UPDATE notifications SET ${sets.join(', ')} WHERE ${shifted} RETURNING id`,
            [...keys.map(key=>state.set[key]),...args]);
          return {affected:r.rows.length};
        },
      };
      return builder;
    },
  };
}

test('notification read and delete endpoints only ever touch the caller rows',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(`CREATE TABLE notifications (
    id uuid PRIMARY KEY, userid uuid NOT NULL, category text, type text, level text,
    title text, body text, link text, dedupekey text, readat timestamptz,
    createdat timestamptz NOT NULL DEFAULT now())`);

  const alice=randomUUID(),bob=randomUUID();
  const pushes=[];
  const gateway={emitToUser(userId,notification){pushes.push([userId,notification.id]);}};
  const service=new NotificationService(fixtureRepo(db),gateway);
  t.after(()=>service.onModuleDestroy());

  const seed=async(userId,title,readAt=null)=>service.create({userId,type:'task',title,readAt});
  await seed(alice,'alice-1');
  await seed(alice,'alice-2');
  await seed(bob,'bob-1');
  await seed(bob,'bob-2');
  // 推送范围：只发给归属账号本人，绝不广播
  assert.deepEqual(pushes.map(([id])=>id),[alice,alice,bob,bob]);
  assert.equal(new Set(pushes.map(([id])=>id)).size,2);

  class RequireUser {canActivate(context){const req=context.switchToHttp().getRequest();
    if(!req.user) throw new UnauthorizedException();return true;}}
  class Fixture {}
  Module({controllers:[NotificationController],providers:[
    {provide:NotificationService,useValue:service},{provide:APP_GUARD, useClass:RequireUser}]})(Fixture);
  const app=await NestFactory.create(Fixture,{logger:false,abortOnError:false});
  t.after(()=>app.close());
  app.setGlobalPrefix('api/v1');
  app.use((req,_res,next)=>{const id=req.headers['x-fixture'];if(id)req.user={id};next()});
  await app.listen(0,'127.0.0.1');
  const base=(await app.getUrl())+'/api/v1/notifications';
  const call=async(method,path,actor,body)=>fetch(base+path,{method,
    headers:Object.assign({'Content-Type':'application/json'},actor?{'x-fixture':actor}:{},
      body?{}:{}),body:body?JSON.stringify(body):undefined});
  const stateOf=async()=>db.query('SELECT id,userid,readat,title FROM notifications ORDER BY createdat, title');

  // 未登录一律 401
  assert.equal((await call('POST','/read-all')).status,401);
  assert.equal((await call('POST',`/${randomUUID()}/read`)).status,401);
  assert.equal((await call('DELETE',`/${randomUUID()}`)).status,401);

  // 单条已读：本人 200；别人的 404 且行不变；重复已读仍然 200
  const aliceRows=(await stateOf()).rows.filter(r=>r.userid===alice);
  const bobRows=(await stateOf()).rows.filter(r=>r.userid===bob);
  const aliceId=(await db.query(`SELECT id FROM notifications WHERE userid=$1 AND title='alice-1'`,[alice])).rows[0].id;
  const bobId=(await db.query(`SELECT id FROM notifications WHERE userid=$1 AND title='bob-1'`,[bob])).rows[0].id;
  assert.equal((await call('POST',`/${aliceId}/read`,alice)).status,200);
  assert.equal((await call('POST',`/${aliceId}/read`,alice)).status,200);
  const afterOwn=(await stateOf()).rows;
  assert.ok(afterOwn.find(r=>r.id===aliceId).readat,'本人通知应被标记已读');
  assert.equal(afterOwn.find(r=>r.id===bobId).readat,null,'别人的通知不能被改');

  assert.equal((await call('POST',`/${bobId}/read`,alice)).status,404);
  assert.equal((await stateOf()).rows.find(r=>r.id===bobId).readat,null,'越权已读必须落空');

  // 全部已读：只影响本人
  const readAll=await call('POST','/read-all',alice);
  assert.equal(readAll.status,200);
  const updated=(await readAll.json()).updated;
  assert.equal(updated,1,'只应标记本人剩余的那一条未读');
  const afterAll=(await stateOf()).rows;
  assert.ok(afterAll.filter(r=>r.userid===alice).every(r=>r.readat),'本人应全部已读');
  assert.ok(afterAll.filter(r=>r.userid===bob).every(r=>!r.readat),'别人的仍应全部未读');

  // 删除：本人 200 且行消失；别人的 404 且行还在
  assert.equal((await call('DELETE',`/${aliceId}`,alice)).status,200);
  assert.equal((await stateOf()).rows.some(r=>r.id===aliceId),false);
  assert.equal((await call('DELETE',`/${bobId}`,alice)).status,404);
  assert.equal((await stateOf()).rows.some(r=>r.id===bobId),true);
  assert.equal((await call('DELETE',`/${bobId}`,bob)).status,200,'本人可以删除自己的');
  assert.equal((await stateOf()).rows.some(r=>r.id===bobId),false);

  // 推送落点：房间名只包含被通知账号，不会广播给别人
  const rooms=[];
  const gatewayOnly=Object.create(NotificationGateway.prototype);
  gatewayOnly.server={to:room=>({emit:(event,payload)=>rooms.push([room,event,payload.id])})};
  gatewayOnly.emitToUser(alice,{id:'push-1'});
  assert.deepEqual(rooms,[['user:'+alice,'notification','push-1']]);

  // 播报与列表行数对齐：alice 还剩 1 条，bob 还剩 1 条
  const remaining=(await stateOf()).rows;
  assert.equal(remaining.filter(r=>r.userid===alice).length,1);
  assert.equal(remaining.filter(r=>r.userid===bob).length,1);
  assert.equal(aliceRows.length,2);assert.equal(bobRows.length,2);
  assert.equal(IsNull()._type,'isNull');
});
