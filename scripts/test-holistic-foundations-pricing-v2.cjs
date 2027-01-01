'use strict';

const { spawnSync } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const runner = path.join(__dirname, 'test-payment-database.cjs');

// Parallel checkout and enrollment race tests commit fixture rows. Give each
// file its own disposable database so the zero-row assertions stay meaningful
// regardless of the order in which Node discovers test files.
const suites = [
  'tests/backend/production-client-lifecycle.test.cjs',
  'tests/backend/payments-v1.test.cjs',
  'tests/backend/production-client-lifecycle-concurrency.test.cjs',
];

for (const suite of suites) {
  const result = spawnSync(process.execPath, [runner, suite], { cwd: root, stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exitCode = result.status ?? 1;
}
