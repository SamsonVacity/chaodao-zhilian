const { test } = require('node:test');
const assert = require('node:assert/strict');
const { personalScope, allowsResource } = require('./src/auth/workspace-scope');
const { planOwnership, simulateOwnership } = require('./src/auth/legacy-ownership-plan');

const ids = ['alice', 'bob', 'ALICE', 'alice-2', 'alice.project', 'alice_2'];
const users = ids.map(id => personalScope({ id }));

test('six distinct account identifiers: 132 personal, public and unassigned decisions', () => {
  for (const actor of users) {
    for (const op of ['read', 'write']) {
      for (const owner of users) {
        assert.equal(allowsResource(actor, owner, op), actor.ownerId === owner.ownerId);
      }
      for (const resource of [null, {}, {kind:'unassigned'}, {kind:'personal',ownerId:null}, {kind:'public'}]) {
        assert.equal(allowsResource(actor, resource, op), resource?.kind === 'public' && op === 'read');
      }
    }
  }
});

test('synthetic drama inventory: no implicit ownership, exact reassignment and reversible isolation', () => {
  const kinds = ['project','episode','file','task','version','trash'];
  const keys = kinds.map(kind => `drama:${kind}:fixture`);
  const before = new Map(keys.map(key => [key, {kind:'unassigned'}]));
  before.set('drama:project:alice', {kind:'unassigned'});
  const { changes, pending } = planOwnership(before,
    keys.map(key => ({key, ownerId:'alice'})), new Set(ids));
  assert.deepEqual(pending, ['drama:project:alice']);
  const after = simulateOwnership(before, changes, 'apply');
  for (const actor of users) {
    for (const [key, resource] of after) {
      const assigned = keys.includes(key) && actor.ownerId === 'alice';
      for (const op of ['read','write']) assert.equal(allowsResource(actor, resource, op), assigned);
    }
  }
  assert.deepEqual(simulateOwnership(after, changes, 'rollback'), before);
});
