// Check actual TypeORM model metadata without booting Nest or connecting to a database.
const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {getMetadataArgsStorage} = require('typeorm');
const {personalScope, allowsResource} = require('./src/auth/workspace-scope');
const metadata = getMetadataArgsStorage();
for (const [label, modulePath] of [
  ['meme asset', './src/meme/entities/meme-asset.entity'],
  ['meme generation', './src/meme/entities/meme-generation.entity'],
  ['notification', './src/notifications/notification.entity'],
]) {
  const exportsOfModule = Object.values(require(modulePath));
  test(`${label}: explicit mapped owner, never infer ownership from resource id`, () => {
    const entities = metadata.tables.filter(table => exportsOfModule.includes(table.target));
    assert.equal(entities.length, 1);
    const entity = entities[0].target;
    const owner = metadata.columns.filter(c => c.target === entity && c.propertyName === 'userId');
    assert.equal(owner.length, 1);
    const alice = personalScope({id:'fixture-a'});
    const bob = personalScope({id:'fixture-b'});
    const record = Object.assign(new entity(), { id: bob.ownerId, userId: alice.ownerId });
    const scope = personalScope({id:record.userId});
    for (const action of ['read','write']) {
      assert.equal(allowsResource(alice,scope,action),true);
      assert.equal(allowsResource(bob,scope,action),false);
    }
    assert.throws(()=>personalScope({id:null}), {status:401});
  });
}
