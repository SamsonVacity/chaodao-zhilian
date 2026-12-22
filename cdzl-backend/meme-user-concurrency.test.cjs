const {test}=require('node:test');
const assert=require('node:assert/strict');
const {MemeService}=require('./src/meme/meme.service');

function repo(rows, updates, counts) {
  return {
    manager:{ query:async(sql,args)=>{
      if(/GROUP BY/i.test(sql)) return [{status:'queued',n:2},{status:'processing',n:1}];
      return [{ n: counts.get(args[0]) ?? 0 }];
    } },
    create: row=>({ id:`new-${rows.length}`, ...row }),
    find:async opts=>{
      const where=Array.isArray(opts.where)?opts.where:[opts.where];
      return rows.filter(row=>where.every(criterion=>
        Object.entries(criterion).every(([key,value])=>row[key]===value)));
    },
    findOne:async opts=>{
      const where=Array.isArray(opts.where)?opts.where:[opts.where];
      return rows.find(row=>where.every(criterion=>
        Object.entries(criterion).every(([key,value])=>row[key]===value))) ?? null;
    },
    save:async row=>row,
    update:async (where,patch)=>{
      updates.push([where,patch]);
      const target=rows.find(row=>Object.entries(where).every(([key,value])=>row[key]===value));
      if(!target)return {affected:0};
      Object.assign(target,patch);
      return {affected:1};
    },
  };
}

const settle=()=>new Promise(resolve=>setTimeout(resolve,30));

test('per-user concurrency is checked against the database, not this process memory',async t=>{
  const saved=process.env.MEME_MAX_CONCURRENT_PER_USER;
  process.env.MEME_MAX_CONCURRENT_PER_USER='1';
  t.after(()=>{ if(saved===undefined) delete process.env.MEME_MAX_CONCURRENT_PER_USER;
    else process.env.MEME_MAX_CONCURRENT_PER_USER=saved; });

  const updates=[];
  // alice 已经在另一个实例里跑着1 个任务，本进程一个都没有
  const counts=new Map([['alice',1],['bob',0]]);
  const rows=[
    {id:'a1',userId:'alice',status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
    {id:'a2',userId:'alice',status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
    {id:'b1',userId:'bob',status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
  ];
  const store=repo(rows,updates,counts);
  const service=new MemeService({},{},store,{});
  const errors=[];
  service.logger={warn(){},error:(...args)=>errors.push(args.join(' '))};
  const dispatched=[];
  const run=service.runGeneration.bind(service);
  service.runGeneration=async id=>{
    dispatched.push(id);
    try { return await run(id); } catch (error) { errors.push(`${id}: ${error?.message || error}`); }
  };
  for(const row of rows) service.queueTask(row.id,row.userId);

  service.pump();
  await settle();

  // bob 没到上限，被派发；alice 已经在别的实例跑着，两条都留在本地队列里
  assert.deepEqual(updates.map(([where])=>where.id),['b1'],
    `dispatched=${JSON.stringify(dispatched)} queue=${JSON.stringify(service.queue)} errors=${errors.join('|')}`);
  // 夹具里没有 sidecar，被领取的任务会一路走到失败态——关键是它被领取了
  assert.notEqual(rows.find(r=>r.id==='b1').status,'queued');
  assert.deepEqual(service.queue.sort(),['a1','a2']);
  assert.equal(rows.find(r=>r.id==='a1').status,'queued');
  assert.equal(rows.find(r=>r.id==='a2').status,'queued');
  assert.equal(service.active,0,'派发结束要把槽位还回去');

  // 上限解除后，同一轮调度能把排队的任务放出去
  counts.set('alice',0);
  service.pump();
  await settle();
  assert.deepEqual(updates.map(([where])=>where.id),['b1','a1','a2']);
  assert.equal(service.queue.length,0);
  assert.deepEqual(dispatched,['b1','a1','a2']);
});

test('submission reports the personal queue position so the studio can explain the wait',async t=>{
  const saved=process.env.MEME_MAX_CONCURRENT_PER_USER;
  process.env.MEME_MAX_CONCURRENT_PER_USER='2';
  t.after(()=>{ if(saved===undefined) delete process.env.MEME_MAX_CONCURRENT_PER_USER;
    else process.env.MEME_MAX_CONCURRENT_PER_USER=saved; });

  const rows=[];
  const service=new MemeService({},{},repo(rows,[],new Map([['alice',2]])),{});
  service.logger={warn(){},error(){}};

  const view=await service.enqueueGeneration('alice',
    {templateKey:'fixture',texts:['a'],assetIds:[],options:{}},['a'],[]);
  assert.ok(view.queue,'提交结果必须带上排队状态');
  assert.deepEqual([view.queue.active,view.queue.limit,view.queue.waiting],[2,2,1]);
  assert.equal(view.status,'queued');
});

test('queue snapshot reports global and personal counts with the fairness policy',async()=>{
  const rows=[
    {id:'q1',userId:'alice',status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
    {id:'q2',userId:'bob',status:'queued',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
    {id:'p1',userId:'alice',status:'processing',assetIdsJson:'[]',textsJson:'[]',optionsJson:'{}'},
  ];
  const service=new MemeService({},{},repo(rows,[],new Map([['alice',1]])),{});
  service.logger={warn(){},error(){}};
  service.queueTask('q1','alice');
  service.queueTask('q2','bob');
  const snapshot=await service.queueSnapshot('alice');
  assert.deepEqual(
    [snapshot.waiting,snapshot.processing,snapshot.concurrency,snapshot.perUserLimit],
    [2,1,2,1]);
  assert.deepEqual(snapshot.mine,{active:1,limit:1,waiting:1});
  assert.match(snapshot.policy,/账号之间轮转派发/);
  assert.match(snapshot.policy,/同一账号内按提交顺序执行/);
  assert.match(snapshot.policy,/超限的任务继续排队/);
});
