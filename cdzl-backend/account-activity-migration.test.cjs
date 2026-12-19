// Capture SQL only. No database connection or credentials are used.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { AccountActivity1797680000000 } = require('./src/migrations/1797680000000-AccountActivity.ts');

async function statements(direction) {
  const sql = [];
  await new AccountActivity1797680000000()[direction]({
    query: async text => sql.push(text.trim().replace(/\s+/g, ' ')),
  });
  return sql;
}

test('activity migration only creates new tables and owner-scoped indexes', async () => {
  const sql = await statements('up');
  assert.equal(sql.length, 4);
  for (const statement of sql) assert.match(statement, /^CREATE (TABLE|INDEX) account_/);
  assert.match(sql[0], /family_id uuid NOT NULL UNIQUE/);
  assert.match(sql[0], /CHECK \(id <> family_id\)/);
  assert.match(sql[1], /user_id, last_seen_at DESC, id DESC\) WHERE revoked_at IS NULL/);
  assert.match(sql[2], /user_id text NOT NULL/);
  assert.match(sql[3], /user_id, occurred_at DESC, id DESC/);
  assert.doesNotMatch(sql.join(' '), /\b(token|secret|hash|user_agent|INSERT|UPDATE|ALTER)\b/i);
});

test('down only targets the two new tables', async () => {
  assert.deepEqual(await statements('down'), [
    'DROP TABLE account_login_events', 'DROP TABLE account_browser_sessions',
  ]);
});
