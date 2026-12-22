const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {ProxyService}=require('./src/proxy/proxy.service');

const owner=randomUUID();
const budget=(tokenCapacity,imageCapacity)=>({period:'daily',tokenCapacity,imageCapacity});

function fakeProxy(rows){
  let index=0;
  const queries=[];
  const proxy=Object.assign(Object.create(ProxyService.prototype),{
    logRepo:{manager:{query:async sql=>{queries.push(sql);return [rows[Math.min(index++,rows.length-1)]]}}},
    rateLimiterService:{checkRateLimit:()=>({allowed:true})},
    logger:{warn(){},error(){},log(){}},
  });
  return {proxy,queries};
}

test('budget gate stays closed while measurement is off or the account is unlinked',async()=>{
  const saved=process.env.MODEL_USAGE_LEDGER;
  try {
    delete process.env.MODEL_USAGE_LEDGER;
    const off=fakeProxy([budget('0',null),{used:'0'},{used:'0'}]);
    await off.proxy.enforceModelBudget({linkedUserId:owner},'chat',{model:'m'},10);
    assert.equal(off.queries.length,0,'usage ledger disabled must not touch the budget tables');

    process.env.MODEL_USAGE_LEDGER='enabled';
    const unlinked=fakeProxy([budget('0',null),{used:'0'},{used:'0'}]);
    await unlinked.proxy.enforceModelBudget({linkedUserId:''},'chat',{model:'m'},10);
    assert.equal(unlinked.queries.length,0,'a token without a platform account has no budget');
  } finally {
    if (saved===undefined) delete process.env.MODEL_USAGE_LEDGER;
    else process.env.MODEL_USAGE_LEDGER=saved;
  }
});

test('budget gate refuses over-quota calls, allows headroom and fails open on read errors',async()=>{
  const saved=process.env.MODEL_USAGE_LEDGER;
  process.env.MODEL_USAGE_LEDGER='enabled';
  try {
    const over=fakeProxy([budget('0',null),{used:'0'},{used:'0'}]);
    await assert.rejects(over.proxy.enforceModelBudget({linkedUserId:owner},'chat',{model:'m'},10),
      e=>e.getStatus()===403 && e.message.includes('已用 0，上限 0，剩余 0'));
    assert.ok(over.queries.length>0);

    const headroom=fakeProxy([budget('1000',null),{used:'60'},{used:'0'}]);
    await headroom.proxy.enforceModelBudget({linkedUserId:owner},'chat',{model:'m'},10);
    assert.ok(headroom.queries.length>0);

    // Images are metered against the image capacity and the requested image count.
    const images=fakeProxy([budget('1000','1'),{used:'0'},{used:'0'}]);
    await assert.rejects(images.proxy.enforceModelBudget({linkedUserId:owner},'image',{model:'m',n:2},0),
      e=>e.getStatus()===403);

    const broken=Object.assign(Object.create(ProxyService.prototype),{
      logRepo:{manager:{query:async()=>{throw new Error('fixture down')}}},
      logger:{warn(){},error(){},log(){}},
    });
    await broken.enforceModelBudget({linkedUserId:owner},'chat',{model:'m'},10);
  } finally {
    if (saved===undefined) delete process.env.MODEL_USAGE_LEDGER;
    else process.env.MODEL_USAGE_LEDGER=saved;
  }
});

test('handleProxy applies the budget before any upstream dispatch',async()=>{
  const saved=process.env.MODEL_USAGE_LEDGER;
  process.env.MODEL_USAGE_LEDGER='enabled';
  try {
    const wired=fakeProxy([budget('0',null),{used:'0'},{used:'0'}]);
    await assert.rejects(
      wired.proxy.handleProxy(
        {body:{model:'m',messages:[]},token:{id:1,models:'m',linkedUserId:owner},headers:{}},
        {}, 'chat'),
      e=>e.getStatus && e.getStatus()===403 && e.message.includes('模型调用额度不足'));
    assert.ok(wired.queries.length>0,'the proxy must consult the budget before dispatching');
  } finally {
    if (saved===undefined) delete process.env.MODEL_USAGE_LEDGER;
    else process.env.MODEL_USAGE_LEDGER=saved;
  }
});
