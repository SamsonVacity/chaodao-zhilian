const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {ProxyService}=require('./src/proxy/proxy.service');
const {usageContext,appendModelUsage}=require('./src/proxy/model-usage');
const prefix=process.env.CDZL_PG_FIXTURE;
test('gateway meters linked usage independently of the existing quota and log pipeline',{skip:!prefix},async t=>{
  const {PGlite}=require(require.resolve('@electric-sql/pglite',{paths:[prefix]}));
  const db=new PGlite('memory://');t.after(()=>db.close());
  await db.exec(readFileSync(join(__dirname,'src/proxy/model-usage.sql'),'utf8'));
  const logs=[],debits=[];
  const proxy=Object.assign(Object.create(ProxyService.prototype),{
    logRepo:{manager:db},logsBufferService:{add:x=>logs.push(x)},
    ratesService:{findRate:async()=>({}),calculateCost:()=>0.25},
    customModelRepo:{findOne:async()=>({imagePrice:'0.2',imageQuota:2})},
    tokensService:{incrementUsage:async(_,n)=>debits.push(n)},logger:{warn(){},error:assert.fail},
  });
  process.env.MODEL_USAGE_LEDGER='enabled';t.after(()=>delete process.env.MODEL_USAGE_LEDGER);
  const token={id:1,linkedUserId:randomUUID()};
  const record=(model,result,estimated=false)=>proxy.recordLog(token,model,'chat',result,10,true,undefined,null,{},estimated);
  await record('a',{usage:{prompt_tokens:3,completion_tokens:7,total_tokens:10}});
  await record('b',{usage:{prompt_tokens:2,completion_tokens:3,total_tokens:5}},true);
  await record('c',{});
  await proxy.recordLog(token,'d','image',{data:[{}]},10,true,undefined,null,{n:3,size:'1024x1024'});
  await record('e',{usage:{total_tokens:9}});
  const rows=(await db.query('SELECT model,quantity::int,source,rated_cost::text,spec FROM resource_model_usage WHERE owner_id=$1 ORDER BY model',[token.linkedUserId])).rows;
  assert.deepEqual(rows.map(r=>[r.model,r.quantity,r.source,r.rated_cost,r.spec]),[
    ['a',10,'reported','0.25',null],['b',5,'estimated','0.25',null],['c',null,'unknown',null,null],
    ['d',1,'reported','0.2','1024x1024'],['e',9,'reported',null,null],
  ]);
  // 非图片请求不带规格；图片规格必须是 WxH，不合法的一律不记
  await appendModelUsage(db,{context:usageContext('meme:fixture'),owner:token.linkedUserId,model:'g',
    kind:'image',success:true,result:{data:[{}]},estimated:false,cost:null,spec:'auto'});
  assert.equal((await db.query(`SELECT spec FROM resource_model_usage WHERE model='g'`)).rows[0].spec,null);
  const context=usageContext('drama:fixture:story:EP01','job-1');
  const log=ctx=>proxy.recordLog(token,'fixture','chat',{},10,false,undefined,ctx.tag,{},false,ctx);
  await log(context);await log(context);
  await log(usageContext(context.tag,'job-1'));
  const scoped=await db.query(`SELECT app,context_tag,task_ref,count(*)::int AS n FROM resource_model_usage
    WHERE owner_id=$1 AND model='fixture' GROUP BY app,context_tag,task_ref`,[token.linkedUserId]);
  assert.deepEqual(scoped.rows,[{app:'drama',context_tag:context.tag,task_ref:'job-1',n:2}]);
  assert.equal(usageContext('other','bad ref').taskRef,null);
  await db.exec('DROP TABLE resource_model_usage');
  await record('f',{usage:{total_tokens:1}});
  assert.equal(logs.length,9);assert.deepEqual(debits,[10,5,6,9,1]);
});
