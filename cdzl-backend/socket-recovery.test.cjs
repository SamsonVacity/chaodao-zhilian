// Isolate transport compatibility from the application gateway and reverse proxy.
// Both dependencies are resolved from the actual workspaces. No application secrets.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const {once} = require('node:events');
const {resolve} = require('node:path');
const {Server} = require('socket.io');
const {io} = require(require.resolve('socket.io-client', {paths:[resolve(__dirname,'../cdzl-frontend')]}));

for (const transport of ['polling','websocket']) {
  test(`installed Socket.IO pair: ${transport} handshake, disconnect and resubscription`, {timeout:10000}, async t => {
    const listener = http.createServer();
    const server = new Server(listener, {transports:[transport], serveClient:false});
    const failures = [];
    let connections = 0;
    server.engine.on('connection_error', error => failures.push(error.code));
    server.on('connection', socket => {
      connections++;
      socket.on('watch-fixture', ack => { socket.join('fixture'); ack(socket.id); });
    });
    listener.listen(0,'127.0.0.1');
    await once(listener,'listening');
    const client = io(`http://127.0.0.1:${listener.address().port}`, {
      autoConnect:false,forceNew:true,transports:[transport],reconnectionAttempts:3,
      reconnectionDelay:50,reconnectionDelayMax:100,randomizationFactor:0,timeout:1500,
    });
    t.after(async()=>{
      client.disconnect();
      listener.closeAllConnections();
      await new Promise(done=>server.close(done));
    });
    const deliveries = [];
    client.on('fixture-progress', seq => deliveries.push(seq));
    client.on('connect_error', err => failures.push(err.message));
    client.on('connect',()=>client.emit('watch-fixture',id=>server.to(id).emit('fixture-progress',connections)));
    const first = once(client,'fixture-progress');
    client.connect();
    assert.deepEqual(await first,[1]);
    const oldId = client.id;
    assert.equal(client.io.engine.transport.name,transport);
    const second = once(client,'fixture-progress');
    server.sockets.sockets.get(oldId).conn.close();
    assert.deepEqual(await second,[2]);
    assert.notEqual(client.id,oldId);
    assert.equal(server.sockets.sockets.has(oldId),false);
    assert.deepEqual([...server.sockets.adapter.rooms.get('fixture')],[client.id]);
    assert.deepEqual(deliveries,[1,2]);
    assert.deepEqual(failures,[]);
  });
}

test('polling upgrades to websocket and recovers after a transient handshake 400', {timeout:10000}, async t => {
  const listener = http.createServer();
  const server = new Server(listener, {serveClient:false});
  let rejected = 0;
  const transports = [];
  server.engine.use((req, res, next) => {
    const query = new URL(req.url, 'http://localhost').searchParams;
    if (!query.has('sid') && rejected === 0) {
      rejected++;
      res.writeHead(400, {'Content-Type':'application/json'});
      res.end(JSON.stringify({message:'transient fixture'}));
      return;
    }
    next();
  });
  server.engine.on('connection', conn => {
    transports.push(conn.transport.name);
    conn.once('upgrade', transport => transports.push(transport.name));
  });
  listener.listen(0,'127.0.0.1');
  await once(listener,'listening');
  const client = io(`http://127.0.0.1:${listener.address().port}`, {
    autoConnect:false,forceNew:true,transports:['polling','websocket'],
    reconnectionAttempts:3,reconnectionDelay:50,reconnectionDelayMax:100,randomizationFactor:0,timeout:1500,
  });
  t.after(async()=>{
    client.disconnect();
    listener.closeAllConnections();
    await new Promise(done=>server.close(done));
  });
  const errors=[];
  client.on('connect_error', err => errors.push(err.description));
  server.on('connection', socket => {
    const ready = () => socket.emit('fixture-ready', socket.id);
    if (socket.conn.transport.name==='websocket') ready();
    else socket.conn.once('upgrade', ready);
  });
  const ready = once(client, 'fixture-ready');
  client.connect();
  const [id] = await ready;
  assert.equal(id, client.id);
  assert.equal(rejected,1);
  assert.deepEqual(errors,[400]);
  assert.deepEqual(transports,['polling','websocket']);
  assert.equal(client.io.engine.transport.name,'websocket');
  assert.equal(server.sockets.sockets.size,1);
});
