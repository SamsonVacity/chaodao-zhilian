const {test} = require('node:test');
const assert = require('node:assert/strict');
const {Server} = require('socket.io');
const {createServer} = require('node:http');
const {once} = require('node:events');
const {resolve} = require('node:path');
const {io} = require(require.resolve('socket.io-client', {paths:[resolve(__dirname,'../cdzl-frontend')]}));
const {NotificationGateway} = require('./src/notifications/notification.gateway');
const {NotificationService} = require('./src/notifications/notification.service');

// Exercise actual gateway routing and Socket.IO membership cleanup without a database.
test('reconnect replaces a disconnected device and leaves other account deliveries intact', {timeout:6000}, async t=>{
  const http = createServer();
  const server = new Server(http,{serveClient:false});
  const clients = [];
  t.after(async()=>{
    for(const client of clients) client.disconnect();
    http.closeAllConnections();
    await new Promise(done=>server.close(done));
  });
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  const gateway = new NotificationGateway({});
  gateway.server = server;
  const rooms = new Map();
  const target = server.to.bind(server);
  for(const userId of ['alice','bob']) {
    server.to = room=>{rooms.set(userId,room);return target(room);};
    gateway.emitToUser(userId,{id:'probe',userId});
  }
  server.to = target;
  assert.notEqual(rooms.get('alice'),rooms.get('bob'));
  const service = new NotificationService({create:row=>({...row}),save:async row=>({...row,id:row.title})},gateway);
  const publish = (userId,title)=>service.create({userId,title,type:'system',content:'Fixture'});
  const observed = [[],[]];
  for(const [i,userId] of ['alice','bob'].entries()) {
    const client=io(`http://127.0.0.1:${http.address().port}`,{transports:['websocket'],forceNew:true,reconnection:false,autoConnect:false});
    clients.push(client);
    client.on('notification',row=>observed[i].push(row.id));
    const connected=once(client,'connect');client.connect();await connected;
    await server.sockets.sockets.get(client.id).join(rooms.get(userId));
  }
  const barrier=async()=>{
    const ready=clients.filter(c=>c.connected).map(c=>once(c,'fixture-ready'));
    server.emit('fixture-ready');await Promise.all(ready);
  };
  await publish('alice','before');await barrier();
  const old=clients[0].id;
  const closed=once(server.sockets.sockets.get(old),'disconnect');
  clients[0].disconnect();await closed;
  assert.equal(server.sockets.adapter.rooms.has(rooms.get('alice')),false);
  await publish('alice','offline');await publish('bob','online');await barrier();
  const connected=once(clients[0],'connect');clients[0].connect();await connected;
  assert.notEqual(clients[0].id,old);
  await server.sockets.sockets.get(clients[0].id).join(rooms.get('bob'));
  await publish('alice','after');await publish('bob','both');await barrier();
  assert.deepEqual(observed,[['before','both'],['online','both']]);
});
