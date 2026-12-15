const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { Client } = require('pg');

if (!/^rva_gate_\d+_\d+$/.test(process.env.RVA_TEST_DATABASE || '') ||
    process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE) {
  throw Error('Disposable loopback database required');
}

test('work assignments, completion attribution, file verification and coaching transcript boundaries', async () => {
  const connection = new Client();
  await connection.connect();
  try {
    await connection.query(readFileSync(path.join(__dirname,'coaching-review.sql'),'utf8'));
  } finally {
    await connection.end();
  }
});
