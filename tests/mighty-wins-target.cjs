'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {checkTarget} = require('../scripts/import-mighty-wins.cjs');

const ref = 'ferlxtisjxdvkjkgkqiy';
const token = (project,role) => 'test.' + Buffer.from(JSON.stringify({ref:project, role})).toString('base64url') + '.fixture';

test('Wins rejects other projects and member credentials before any network request', async t => {
  const network = t.mock.method(global, 'fetch', () => assert.fail('Unexpected request'));
  for (const key of [undefined, 'invalid', token('other','service_role'), token(ref,'authenticated')]) {
    await assert.rejects(checkTarget(key), /preview key|project or role/);
  }
  assert.equal(network.mock.callCount(),0);
});

test('Wins requires the TEST response header and import endpoint on the read-only check', async t => {
  let project = 'other';
  let paths = {};
  t.mock.method(global, 'fetch', (url, options) => {
    assert.equal(url,'https://' + ref + '.supabase.co/rest/v1/');
    assert.equal(options.method ?? 'GET','GET');
    assert.equal(options.redirect,'error');
    return Response.json({paths}, {headers:{'sb-project-ref':project}});
  });
  const key = token(ref,'service_role');
  await assert.rejects(checkTarget(key), /target check/);
  project = ref;
  await assert.rejects(checkTarget(key), /unavailable/);
  paths = {'/rpc/import_mighty_wins':{post:{}}};
  assert.equal((await checkTarget(key)).apikey,key);
});
