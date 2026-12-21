const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {createServer}=require('node:http');
const {randomBytes,randomUUID}=require('node:crypto');
const {Server}=require('socket.io');
const {io}=require(require.resolve('socket.io-client',{paths:[require('node:path').resolve(__dirname,'../cdzl-frontend')]}));
const {JwtService}=require('@nestjs/jwt');
const {NotificationGateway}=require('./src/notifications/notification.gateway');
const {UsersService}=require('./src/users/users.service');

test('suspend and restore before the next socket check still retires both prior devices', {timeout:8000},async t=>{
  const http=createServer(),server=new Server(http,{serveClient:false});
  const clients=[],jwt=new JwtService({secret:randomBytes(48).toString('hex')});
  t.after(async()=>{for(const c of clients)c.disconnect();http.closeAllConnections();await new Promise(done=>server.close(done))});
  let account={id:'alice',role:'user',isActive:true};
  const devices=new Map();
  const db={query:async(sql,[owner,sid])=>{
    if(sql.startsWith('UPDATE account_browser_sessions')){
      for(const device of devices.values())if(device.owner===owner)device.active=false;
      return [];
    }
    assert.match(sql,/^SELECT revoked_at IS NULL/);
    const row=devices.get(sid);
    return row?.owner===owner?[{active:row.active}]:[];
  }};
  const repo={...db,createQueryBuilder:()=>({select(){return this},where(){return this},orderBy(){return this},setLock(){return this},getMany:async()=>[]}),
    findOne:async()=>({...account}),save:async row=>account={...row}};
  repo.manager={transaction:async(_,run)=>run({getRepository:()=>repo})};
  const users=new UsersService(repo,{});
  const gateway=new NotificationGateway(jwt,db);
  gateway.server=server;gateway.checkIntervalMs=100;
  server.on('connection',async s=>{
    s.once('disconnect',()=>gateway.handleDisconnect(s));
    await gateway.handleConnection(s);
    if(s.connected)s.emit('ready');
  });
  http.listen(0,'127.0.0.1');await once(http,'listening');
  async function connect(owner){
    const sid=randomUUID();devices.set(sid,{owner,active:true});
    const token=jwt.sign({sub:owner,sid,tokenUse:'access'},{expiresIn:60});
    const c=io(`http://127.0.0.1:${http.address().port}`,{auth:{token},transports:['websocket'],forceNew:true,autoConnect:false,reconnection:false});
    clients.push(c);const ready=once(c,'ready');c.connect();await ready;return c;
  }
  const [one,two,peer]=await Promise.all(['alice','alice','bob'].map(connect));
  const closed=Promise.all([once(one,'disconnect'),once(two,'disconnect')]);
  await users.updateStatus('alice',false);
  await users.updateStatus('alice',true);
  assert.equal(account.isActive,true);
  await closed;
  assert.equal(server.sockets.adapter.rooms.has('user:alice'),false);
  const fresh=await connect('alice');
  for(const [owner,c] of [['alice',fresh],['bob',peer]]){
    const received=once(c,'notification');gateway.emitToUser(owner,{id:owner});
    assert.deepEqual(await received,[{id:owner}]);
  }
});
