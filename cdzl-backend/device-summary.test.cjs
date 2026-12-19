const { test } = require('node:test');
const assert = require('node:assert/strict');
const { deviceSummary } = require('./src/auth/device-summary.ts');

for (const [agent, browser, os] of [
  ['Mozilla/5.0 (Windows NT 10.0) Chrome/125.0 Safari/537.36 Edg/125', 'Edge', 'Windows'],
  ['Mozilla/5.0 (Linux; Android 14) Chrome/125.0 Mobile Safari/537.36', 'Chrome', 'Android'],
  ['Mozilla/5.0 (iPhone; CPU like Mac OS X) FxiOS/120 Mobile/1 Safari/605', 'Firefox', 'iOS'],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X) Version/17.0 Mobile/15 Safari/605', 'Safari', 'iPadOS'],
  [null, null, null],
  ['private-custom-agent', null, null],
  ['x'.repeat(512) + ' Firefox/1', null, null],
]) {
  test(`device display labels: ${browser}/${os}`, () => {
    assert.deepEqual(deviceSummary(agent), { browser, os });
  });
}
