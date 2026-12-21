const {test}=require('node:test');
const assert=require('node:assert/strict');
const {once}=require('node:events');
const {createServer}=require('node:http');
const {randomBytes,randomUUID}=require('node:crypto');
const {Server}=require('socket.io');
const {io}=require(require.resolve('socket.io-client',{paths:[require('node:path').resolve(__dirname,'../cdzl-frontend')]}));
const {JwtService}=require('@nestjs/jwt');
const {NotificationGateway}=require('./src/notifications/notification.gateway');
test('notification gateway automatically joins active devices and disconnects a revoked peer on recheck',{timeout:6000},async t=>{
  const http=createServer(),server=new Server(http,{serveClient:false});
  const jwt=new JwtService({secret:randomBytes(48).toString('hex')});
  const active=new Map(),clients=[];
  const gateway=new NotificationGateway(jwt,{query:async(_, [id,sid])=>[{active:active.get(id)===sid}]});
  gateway.server=server;gateway.checkIntervalMs=40;
  server.on('connection',async s=>{
    s.once('disconnect',()=>gateway.handleDisconnect(s));
    await gateway.handleConnection(s);
    if(s.connected)s.emit('fixture-ready');
  });
  t.after(async()=>{for(const client of clients)client.disconnect();http.closeAllConnections();await new Promise(done=>server.close(done))});
  http.listen(0,'127.0.0.1');await once(http,'listening');
  for(const sub of ['alice','bob']){
    const sid=randomUUID();active.set(sub,sid);
    const client=io(`http://127.0.0.1:${http.address().port}`,{autoConnect:false,forceNew:true,reconnection:false,transports:['websocket'],auth:{token:jwt.sign({sub,sid,tokenUse:'access'},{expiresIn:60})}});
    clients.push(client);const ready=once(client,'fixture-ready');client.connect();await ready;
    assert.ok(server.sockets.adapter.rooms.get('user:'+sub)?.has(client.id));
  }
  const closed=once(clients[0],'disconnect');active.delete('alice');await closed;
  assert.equal(server.sockets.adapter.rooms.has('user:alice'),false);
  const delivered=once(clients[1],'notification');gateway.emitToUser('bob',{id:'notice'});
  assert.deepEqual(await delivered,[{id:'notice'}]);
});

test('a stalled session check closes a live notification socket and late completion cannot restart checks',{timeout:4000},async t=>{
  const http=createServer(),server=new Server(http,{serveClient:false});
  const jwt=new JwtService({secret:randomBytes(48).toString('hex')});
  let queries=0, socket;
  const pending=Promise.withResolvers();
  const gateway=new NotificationGateway(jwt,{query:async()=>++queries===1?[{active:true}]:pending.promise});
  gateway.server=server;gateway.checkIntervalMs=30;gateway.checkTimeoutMs=50;
  server.on('connection',async s=>{
    socket=s;
    s.once('disconnect',()=>gateway.handleDisconnect(s));
    await gateway.handleConnection(s);
    if(s.connected)s.emit('fixture-ready');
  });
  http.listen(0,'127.0.0.1');await once(http,'listening');
  const token=jwt.sign({sub:'fixture',sid:randomUUID(),tokenUse:'access'},{expiresIn:60});
  const client=io(`http://127.0.0.1:${http.address().port}`,{autoConnect:false,forceNew:true,reconnection:false,transports:['websocket'],auth:{token}});
  t.after(async()=>{pending.resolve([]);client.disconnect();http.closeAllConnections();await new Promise(done=>server.close(done))});
  const ready=once(client,'fixture-ready'),closed=once(client,'disconnect');
  client.connect();await ready;await closed;
  assert.equal(queries,2);
  pending.resolve([{active:true}]);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(socket.connected,false);
  assert.equal(gateway.checks.has(socket),false);
  assert.equal(server.sockets.adapter.rooms.has('user:fixture'),false);
});

test('expiry during room join closes the connection without scheduling another check',async t=>{
  let now=100000;
  t.mock.method(Date,'now',()=>now);
  const gateway=new NotificationGateway({verify:()=>({sub:'fixture',sid:'device',exp:101,tokenUse:'access'})},
    {query:async()=>[{active:true}]});
  let disconnected=0;
  const socket={connected:true,handshake:{auth:{token:'fixture'}},
    async join(){now=101000},disconnect(){this.connected=false;disconnected++}};
  await gateway.handleConnection(socket);
  assert.equal(disconnected,1);
  assert.equal(socket.cdzlUserId,undefined);
  assert.equal(gateway.checks.has(socket),false);
});

test('signed but non-device notification handshakes close without joining rooms or querying storage',async()=>{
  const jwt=new JwtService({secret:randomBytes(48).toString('hex')});
  const gateway=new NotificationGateway(jwt,{query:assert.fail});
  for(const fields of [{},{sid:' '},{sid:randomUUID(),purpose:'mfa'},{sid:randomUUID(),tokenUse:'refresh'}]){
    const token=jwt.sign({sub:'fixture',...fields},{expiresIn:60});
    let closed=false;
    const socket={connected:true,handshake:{auth:{token}},join:assert.fail,
      disconnect(force){closed=force;this.connected=false}};
    await gateway.handleConnection(socket);
    assert.equal(closed,true);
    assert.equal(gateway.checks.has(socket),false);
  }
});
