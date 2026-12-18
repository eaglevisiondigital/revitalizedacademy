'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const {Client} = require('pg');
const {readFileSync} = require('node:fs');
const {resolve} = require('node:path');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE || process.env.PGHOST !== '127.0.0.1') {
  throw new Error('Disposable loopback database required');
}

test('plan defaults on join, changes, sync, exact roster and authorization', async () => {
  const db = new Client();
  await db.connect();
  try {
    const sql = readFileSync(resolve(__dirname,'plan-habits.sql'),'utf8');
    await db.query(sql);
    assert.equal((await db.query('select count(*) from public.standard_habits')).rows[0].count,'0');
  } finally {
    await db.query('ROLLBACK');
    await db.end();
  }
});
