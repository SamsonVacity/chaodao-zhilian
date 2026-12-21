const {test} = require('node:test');
const assert = require('node:assert/strict');
const {personalScope, allowsResource} = require('./src/auth/workspace-scope');
const alice = personalScope({id:'alice', role:'admin'});
const bob = personalScope({id:'bob'});

test('principal ID only; scope immutable; missing identity rejected', () => {
  assert.deepEqual(alice, {kind:'personal',ownerId:'alice'});
  assert(Object.isFrozen(alice));
  for (const id of [undefined,null,0,'',' ', ' alice']) assert.throws(()=>personalScope({id}),{status:401});
});
test('admin role does not grant cross-owner access to personal resources', () => {
  for (const op of ['read','write']) {
    assert.equal(allowsResource(alice, alice, op), true);
    assert.equal(allowsResource(alice, bob, op), false);
    assert.equal(allowsResource(bob, alice, op), false);
  }
});
test('public is read-only; unknown and unassigned records are not public', () => {
  assert.equal(allowsResource(alice,{kind:'public'},'read'),true);
  assert.equal(allowsResource(alice,{kind:'public'},'write'),false);
  for (const record of [null,undefined,{kind:'unassigned'},{kind:'personal'},{kind:'other'},{}]) {
    for (const op of ['read','write']) assert.equal(allowsResource(alice,record,op),false);
  }
  assert.equal(allowsResource(alice,alice,'unknown'),false);
});
