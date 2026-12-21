const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {NotificationService} = require('./src/notifications/notification.service');

function fixture() {
  const pending = new Map();
  const delivered = [];
  const service = new NotificationService({
    create: row => ({...row}),
    save: row => new Promise((resolve,reject) => pending.set(row.userId, {
      commit: () => resolve({...row,id:'saved-'+row.userId}), reject,
    })),
  }, {emitToUser: (owner, payload) => delivered.push([owner,payload.id])});
  const create = userId => service.create({userId,type:'system',title:'Fixture',content:'Synthetic'});
  return {pending,delivered,create};
}

test('out-of-order saves deliver only committed notifications to their own users', async () => {
  const {pending,delivered,create} = fixture();
  const first = create('alice');
  const second = create('bob');
  await Promise.resolve();
  assert.deepEqual(delivered,[]);
  pending.get('bob').commit();
  await second;
  assert.deepEqual(delivered,[['bob','saved-bob']]);
  pending.get('alice').commit();
  await first;
  assert.deepEqual(delivered,[['bob','saved-bob'],['alice','saved-alice']]);
});

test('a failed write never produces a phantom push or cancels a different owner', async () => {
  const {pending,delivered,create} = fixture();
  const both = Promise.allSettled([create('alice'),create('bob')]);
  await Promise.resolve();
  pending.get('alice').reject(new Error('synthetic storage failure'));
  pending.get('bob').commit();
  const results = await both;
  assert.equal(results[1].status,'fulfilled');
  assert.deepEqual(delivered,[['bob','saved-bob']]);
});
