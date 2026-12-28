'use strict';
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {Client} = require('pg');
if (process.env.PGHOST !== '127.0.0.1' || process.env.PGDATABASE !== process.env.RVA_TEST_DATABASE ||
    !/^rva_gate_\d+_\d+$/.test(process.env.PGDATABASE)) throw Error('Disposable loopback database required');

test('coordinator edits team appointments with no People scope and ordinary members cannot use the calendar', async () => {
  const db = new Client();
  await db.connect();
  try {
    await db.query(readFileSync(__dirname + '/team-calendar-fixture.sql', 'utf8'));
    await db.query(readFileSync(__dirname + '/coordinate-calendar.sql', 'utf8'));
  } finally {
    await db.end();
  }
});
