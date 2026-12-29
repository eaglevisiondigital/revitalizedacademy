'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { commit } = require('../config/repdb-source.json');

const dataset = 'exercises.json';
const license = 'LICENSE-DATA.md';
const backend = { allowContentsFallback: true };
const digest = value => createHash('sha256').update(value).digest('hex');

// Exercise the actual preparer without republishing the licensed snapshot or using the network.
function fixture(t, ids = [1, 2]) {
  // Keep synthetic fixture diagnostics out of the real snapshot's CI log.
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'repdb-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  for (const dir of ['scripts', 'config']) fs.mkdirSync(path.join(root, dir));
  const script = path.join(root, 'scripts/prepare-repdb.cjs');
  fs.copyFileSync(require.resolve('../scripts/prepare-repdb.cjs'), script);
  const bytes = {
    [dataset]: JSON.stringify({ schema_version: 3, count: 2, exercises: ids.map(id => ({ id })) }),
    [license]: 'test licence',
  };
  fs.writeFileSync(path.join(root, 'config/repdb-source.json'), JSON.stringify({
    commit, schema_version: 3, count: 2, dataset_sha256: digest(bytes[dataset]), license_sha256: digest(bytes[license]),
  }));
  const location = name => path.join(root, 'netlify/private-repdb', name);
  return { prepare: require(script).prepare, bytes, location };
}

for (const name of [dataset, license]) {
  test('backend retrieves the same pinned ' + name + ' after HTTP failure, then reuses verified cache', async t => {
    const { prepare, bytes, location } = fixture(t);
    const calls = [];
    t.mock.method(globalThis, 'fetch', async (url, options) => {
      calls.push([url, options]);
      const file = new URL(url).pathname.split('/').pop();
      if (file === name && url.startsWith('https://raw.')) return new Response(null, { status: 503 });
      return new Response(bytes[file]);
    });
    await prepare(backend);
    const idx = name === dataset ? 0 : 1;
    assert.equal(calls[idx][0], 'https://raw.githubusercontent.com/RepDB/exercise-dataset/' + commit + '/' + name);
    const [url, options] = calls[idx + 1];
    assert.equal(url, 'https://api.github.com/repos/RepDB/exercise-dataset/contents/' + name + '?ref=' + commit);
    assert.deepEqual(options.headers, { Accept: 'application/vnd.github.raw+json' });
    assert.ok(options.signal instanceof AbortSignal);
    assert.match(console.warn.mock.calls[0].arguments[0], /raw HTTP 503/);
    for (const file of [dataset, license]) assert.equal(fs.readFileSync(location(file), 'utf8'), bytes[file]);
    await prepare(backend);
    assert.equal(calls.length, 3);
  });

  test('rejects mismatched fallback bytes for ' + name, async t => {
    const { prepare, bytes, location } = fixture(t);
    t.mock.method(globalThis, 'fetch', async url => {
      const file = new URL(url).pathname.split('/').pop();
      if (file !== name) return new Response(bytes[file]);
      if (url.startsWith('https://raw.')) throw new TypeError('connection lost');
      return new Response('different bytes');
    });
    await assert.rejects(prepare(backend), /source\/license changed/);
    assert.equal(fs.existsSync(location(name)), false);
  });
}

test('a successful HTTP response with a wrong digest cannot trigger fallback', async t => {
  const { prepare } = fixture(t);
  const request = t.mock.method(globalThis, 'fetch', async () => new Response('mismatch'));
  await assert.rejects(prepare(backend), /source\/license changed/);
  assert.equal(request.mock.callCount(), 1);
});

test('both endpoints unavailable fails closed with filename and statuses, never the body', async t => {
  const { prepare } = fixture(t);
  const request = t.mock.method(globalThis, 'fetch', async url =>
    new Response('private-body', { status: url.startsWith('https://raw.') ? 502 : 403 }));
  await assert.rejects(prepare(backend), err => {
    assert.match(err.message, /exercises\.json.*502.*403/);
    assert.doesNotMatch(err.message, /private-body/);
    return true;
  });
  assert.equal(request.mock.callCount(), 2);
});

test('default build remains single-source', async t => {
  const { prepare } = fixture(t);
  const request = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 503 }));
  await assert.rejects(prepare(), /Pinned RepDB source unavailable/);
  assert.equal(request.mock.callCount(), 1);
});

test('duplicate IDs still fail snapshot validation', async t => {
  const { prepare, bytes } = fixture(t, [1, 1]);
  t.mock.method(globalThis, 'fetch', async url => new Response(bytes[new URL(url).pathname.split('/').pop()]));
  await assert.rejects(prepare(backend), /shape\/count mismatch/);
});
