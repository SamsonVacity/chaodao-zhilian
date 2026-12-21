const {test} = require('node:test');
const assert = require('node:assert/strict');
const {planOwnership, simulateOwnership} = require('./src/auth/legacy-ownership-plan');
const {personalScope, allowsResource} = require('./src/auth/workspace-scope');
const alice = personalScope({id:'alice'}), bob = personalScope({id:'bob'});
const owners = new Set(['alice','bob']);
const inventory = new Map([
  ['drama:one',{kind:'unassigned'}], ['drama:alice',{kind:'unassigned'}],
  ['template:common',{kind:'public'}], ['drama:owned',bob],
]);
const row = {key:'drama:one',ownerId:'alice'};

test('unreviewed resources remain invisible even when a name resembles an account', () => {
  const empty = planOwnership(inventory,[],owners);
  assert.deepEqual(empty.changes,[]);
  assert.deepEqual(empty.pending,['drama:one','drama:alice']);
  const {changes,pending} = planOwnership(inventory,[row],owners);
  assert.deepEqual(pending,['drama:alice']);
  const after = simulateOwnership(inventory,changes,'apply');
  for (const action of ['read','write']) {
    assert(!allowsResource(alice,inventory.get(row.key),action));
    assert(allowsResource(alice,after.get(row.key),action));
    assert(!allowsResource(bob,after.get(row.key),action));
    assert(!allowsResource(alice,after.get('drama:alice'),action));
  }
  assert.deepEqual(simulateOwnership(after,changes,'rollback'),inventory);
});
test('unknown resources, owner mismatch, duplicate and non-private assignments stop planning', () => {
  for(const input of [[row,row],[row,{...row,ownerId:'bob'}],[{...row,ownerId:'missing'}],
    ...['missing','template:common','drama:owned',''].map(key=>[{...row,key}])]) {
    assert.throws(()=>planOwnership(inventory,input,owners));
  }
});
test('stale apply and rollback never overwrite an intervening assignment', () => {
  const {changes} = planOwnership(inventory,[row],owners);
  const changed = new Map(inventory).set(row.key,bob);
  for(const dir of ['apply','rollback']) assert.throws(()=>simulateOwnership(changed,changes,dir),/Inventory changed/);
  assert.equal(changed.get(row.key),bob);
});
