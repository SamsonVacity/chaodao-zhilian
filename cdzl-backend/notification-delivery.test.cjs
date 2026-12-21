const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {NotificationGateway} = require('./src/notifications/notification.gateway');
const {NotificationService} = require('./src/notifications/notification.service');
const {Server} = require('socket.io');
const {createServer} = require('node:http');
const {once} = require('node:events');
const {resolve} = require('node:path');
const {io} = require(require.resolve('socket.io-client', {paths:[resolve(__dirname,'../cdzl-frontend')]}));

test('notification gateway routes real socket events to the requested owner only', {timeout:8000}, async t=>{
  const http = createServer();
  const server = new Server(http,{serveClient:false});
  const gateway = new NotificationGateway({});
  gateway.server = server;
  const clients = [];
  t.after(async()=>{
    for(const client of clients) client.disconnect();
    http.closeAllConnections();
    await new Promise(done=>server.close(done));
  });
  http.listen(0,'127.0.0.1');
  await once(http,'listening');
  const rooms = new Map();
  const target = server.to.bind(server);
  let owner;
  server.to = room=>{rooms.set(owner,room);return target(room);};
  const a='fixture-alice', b='fixture-bob';
  // Discover the actual gateway room mapping, without relying on a specific prefix.
  for(owner of [a,b]) gateway.emitToUser(owner,{userId:owner,title:'fixture-probe'});
  assert.equal(rooms.size,2);
  assert.notEqual(rooms.get(a),rooms.get(b));
  const events = [[],[],[]];
  for(const [i,id] of [a,a,b].entries()){
    const client=io(`http://127.0.0.1:${http.address().port}`,{transports:['websocket'],forceNew:true,reconnection:false,autoConnect:false});
    clients.push(client);
    client.onAny((event,data)=>{if(event!=='barrier')events[i].push([event,data]);});
    const ready=once(client,'connect');client.connect();await ready;
    await server.sockets.sockets.get(client.id).join(rooms.get(id));
  }
  server.to = target;
  const repo = {create:data=>({...data}),async save(row){return {...row,id:'notice-'+row.userId};}};
  const service = new NotificationService(repo,gateway);
  for(const userId of [a,b]) await service.create({userId,type:'system',title:'Fixture',content:'Synthetic notice'});
  const barriers=clients.map(client=>once(client,'barrier'));
  server.emit('barrier'); await Promise.all(barriers);
  for(const [i,id] of [a,a,b].entries()){
    assert.equal(events[i].length,1);
    assert.equal(events[i][0][0],'notification');
    assert.equal(events[i][0][1].id,'notice-'+id);
  }
});

test('notification creation persists before sending to the same owner', async()=>{
  const saved=[], targets=[];
  const repo={create: data=>({...data}),async save(row){const item={...row,id:'notice-'+saved.length};saved.push(item);return item;}};
  const service = new NotificationService(repo,{emitToUser(owner){assert.equal(saved.at(-1).userId,owner);targets.push(owner);}});
  for(const userId of ['fixture-alice','fixture-bob']){
    await service.create({userId,type:'system',title:'Fixture',content:'Synthetic notice'});
  }
  assert.deepEqual(saved.map(row=>row.userId),['fixture-alice','fixture-bob']);
  assert.deepEqual(targets,['fixture-alice','fixture-bob']);
});
