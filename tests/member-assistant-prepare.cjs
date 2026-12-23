'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const { gunzipSync } = require('node:zlib');
const { spawnSync } = require('node:child_process');
const { prepare, writePrivateFile } = require('../scripts/staging/member-assistant/prepare.cjs');

const hash = value => createHash('sha256').update(value).digest('hex');
const root = path.resolve(__dirname, '..');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'member-assistant-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const html = '<p>Red &amp; <strong>blue</strong></p><script>skip()</script><p hidden>omit</p><p>💡<br>Light</p>';
  fs.writeFileSync(path.join(dir, 'KB-001.html'), html);
  const index = [{ id: 'KB-001', sha256: hash(html), passages: [
    { start: 11, end: 19, textSha256: hash('💡 Light') },
    { start: 0, end: 10, textSha256: hash('Red & blue') }
  ] }];
  return { dir, index };
}

test('extracts exact text in index order, preserving inline words, entities and UTF-16 offsets', t => {
  const { dir, index } = fixture(t);
  const compressed = Buffer.from(prepare(index, dir), 'base64');
  assert.deepEqual(JSON.parse(gunzipSync(compressed)), ['💡 Light', 'Red & blue']);
});

test('missing, changed, misaligned or unverified inputs fail the whole preparation', t => {
  const { dir, index } = fixture(t);
  const [source] = index;
  assert.throws(() => prepare([], dir), /Empty/);
  assert.throws(() => prepare([{ ...source, id: '../KB-001' }], dir), /Invalid source/);
  assert.throws(() => prepare([{ ...source, id: 'KB-002' }], dir), /ENOENT/);
  assert.throws(() => prepare([{ ...source, sha256: hash('other') }], dir), /Source mismatch/);
  const last = source.passages.at(-1);
  for (const end of [0, 20, 1.5]) {
    last.end = end;
    assert.throws(() => prepare(index, dir), /Invalid passage range/);
  }
  last.end = 9;
  assert.throws(() => prepare(index, dir), /Excerpt mismatch/);
});

test('output stays private, cannot overwrite existing files, and CLI errors never dump content', t => {
  const dir = path.join(root, '.staging-private');
  fs.mkdirSync(dir, { mode: 0o700, recursive: true });
  const name = randomUUID() + '.b64';
  const filename = path.join(dir, name);
  writePrivateFile(filename, 'sample');
  t.after(() => fs.unlinkSync(filename));
  assert.equal(fs.statSync(filename).mode & 0o777, 0o600);
  assert.throws(() => writePrivateFile(filename, 'replacement'), /EEXIST/);
  assert.equal(fs.readFileSync(filename, 'utf8'), 'sample');
  assert.throws(() => writePrivateFile(path.join(root, name), 'sample'), /Private output/);
  const run = spawnSync(process.execPath, ['scripts/staging/member-assistant/prepare.cjs', 'unused', 'unexpected'], {
    cwd: root, encoding: 'utf8'
  });
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.match(run.stderr, /^Could not prepare member excerpts\.[^\n]+\n$/);
});

test('tracked index only contains source descriptors, passage commitments and search topics', () => {
  const index = require('../config/member-assistant.json');
  for (const doc of index) {
    assert.deepEqual(Object.keys(doc).sort(), ['id', 'passages', 'sha256', 'title']);
    assert.match(doc.id, /^KB-\d{3}$/);
    assert.match(doc.sha256, /^[a-f0-9]{64}$/);
    for (const passage of doc.passages) {
      assert.deepEqual(Object.keys(passage).sort(), ['end', 'locator', 'start', 'textSha256', 'topics']);
      assert.match(passage.textSha256, /^[a-f0-9]{64}$/);
      assert.ok(passage.start >= 0 && passage.end > passage.start);
    }
  }
});
