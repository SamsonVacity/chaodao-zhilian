const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {NotificationService} = require('./src/notifications/notification.service');

for (const owner of ['fixture-alice', 'fixture-bob']) {
  test(`notification counts and mutations retain owner scope for ${owner}`, async () => {
    const calls = [];
    const repo = {
      createQueryBuilder() {
        const clauses = [];
        return {
          update() {return this;},
          set() {return this;},
          where(sql, params) {clauses.length = 0; return this.andWhere(sql, params);},
          andWhere(sql, params) {clauses.push([sql, params]); return this;},
          async execute() {
            const bindings = Object.assign({}, ...clauses.map(([,args]) => args));
            const sql = clauses.map(([part])=>part).join(' AND ');
            const match = /user_?id["`]?\s*=\s*:(\w+)/i.exec(sql);
            assert.ok(match, 'bulk update must filter on userId');
            assert.doesNotMatch(sql,/\bOR\b/i);
            calls.push(['update',{userId:bindings[match[1]]}]);
            return {affected:1};
          },
        };
      },
      async count({where}) {calls.push(['count', where]); return 1;},
      async countBy(where) {calls.push(['count', where]); return 1;},
      async findOne({where}) {
        calls.push(['lookup', where]);
        assert.equal(where.userId,owner);
        assert.equal(where.id,id);
        return {id,userId:owner,isRead:false,readAt:null};
      },
      async save(entity) {calls.push(['update',entity]); return entity;},
      async remove(entity) {calls.push(['delete',entity]); return entity;},
      async update(where) {calls.push(['update', where]); return {affected:1};},
      async delete(where) {calls.push(['delete', where]); return {affected:1};},
    };
    const service = new NotificationService(repo, {emitToUser(id) {assert.equal(id, owner);}});
    const id = 'fixture-notice';
    for (const [method, operation, single] of [
      ['unreadCount','count',false], ['markRead','update',true],
      ['markAllRead','update',false], ['remove','delete',true],
    ]) {
      calls.length = 0;
      await service[method](owner, ...(single ? [id] : []));
      assert.ok(calls.some(([op]) => op === operation),method);
      for (const [op, where] of calls) {
        assert.equal(where.userId,owner,method);
        if (single && op === operation) assert.equal(where.id,id,method);
      }
    }
  });
}
