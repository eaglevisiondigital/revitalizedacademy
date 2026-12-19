'use strict';

const assert = require('node:assert/strict');
const {readdirSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');

const root = path.join(__dirname, '..', 'supabase');
const environments = readdirSync(path.join(root, 'environment-migrations'), {withFileTypes: true})
  .filter(entry => entry.isDirectory())
  .map(entry => path.join('environment-migrations', entry.name));

// The SQL restore runner can execute two differently named files with the same
// prefix, but the Supabase ledger identifies a migration by its version alone.
function checkVersions(files) {
  const versions = new Map();
  for (const file of files) {
    const version = /^(\d{14})_.+\.sql$/.exec(file)?.[1];
    assert.ok(version, `Invalid migration filename: ${file}`);
    assert.ok(!versions.has(version), `Duplicate migration version: ${versions.get(version)} and ${file}`);
    versions.set(version, file);
  }
}

// Each environment has a separate history, including distinct beta and
// mainline editions of the same RepDB migration.
for (const directory of ['migrations', ...environments]) {
  test(`${directory} has unique Supabase migration versions`, () => {
    const files = readdirSync(path.join(root, directory)).filter(file => file.endsWith('.sql'));
    checkVersions(files);
  });
}

test('a different migration name cannot reuse a version in the same history', () => {
  assert.throws(() => checkVersions([
    '20261214122841_rva_billing_invoices.sql',
    '20261214122841_second_migration.sql',
  ]), /Duplicate migration version/);
});
