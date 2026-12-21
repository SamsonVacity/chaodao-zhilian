const {test} = require('node:test');
const assert = require('node:assert/strict');
require('reflect-metadata');
const {NotificationService} = require('./src/notifications/notification.service');

for (const owner of ['fixture-alice','fixture-bob']) {
  test(`notification reads are owner-scoped for ${owner}`, async () => {
    const operations = [];
    const repo = {
      async find(options) {operations.push(options.where); return [];},
      async findAndCount(options) {operations.push(options.where); return [[],0];},
      async count(options) {operations.push(options.where); return 0;},
      async countBy(where) {operations.push(where); return 0;},
    };
    const service = new NotificationService(repo, {});
    await service.list(owner, 1, 10);
    assert.ok(operations.length > 0);
    for (const where of operations) assert.equal(where.userId, owner);
  });
}
