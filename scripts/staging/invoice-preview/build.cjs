'use strict';
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const {resolve} = require('node:path');
const {run} = require('node:test');

// The tests share this process, so the socket and fetch guards apply throughout.
require('../managed-setup/offline.cjs');
const root = resolve(__dirname, '../../..');
const prices = [9900, 26700, 47400, 82800];
const modulePath = 'portal/portal-invoices.js';

async function checks() {
  const stream = run({files: [resolve(root, 'tests/enrollment-invoice.test.mjs')],
    isolation: 'none', concurrency: 1, timeout: 60000});
  const passedCADCents = [];
  let summary;
  for await (const {type, data} of stream) {
    if (type === 'test:summary' && !data.file) summary = data;
    if (type === 'test:pass' && !data.skip && !data.todo) {
      const cents = prices.find(price => data.name === 'invoice CAD ' + price);
      if (cents) passedCADCents.push(cents);
    }
  }
  assert(summary?.success);
  const {tests, passed, failed, skipped, todo, cancelled} = summary.counts;
  assert(tests > prices.length && tests === passed && failed + skipped + todo + cancelled === 0);
  assert.deepEqual(passedCADCents.sort((a, b) => a - b), prices);
  return {tests, passed, failed, passedCADCents};
}

function asset(relative) {
  const path = resolve(root, relative);
  assert(fs.realpathSync(path) === path && fs.lstatSync(path).isFile());
  return fs.readFileSync(path);
}

async function build() {
  const [commit, deploy] = process.argv.slice(2);
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(deploy, /^[0-9a-f]{24}$/);
  const invoice = asset(modulePath);
  const result = await checks();
  assert(invoice.equals(asset(modulePath)));
  const invoiceSha256 = createHash('sha256').update(invoice).digest('hex');
  const proof = {synthetic: true, commit, ...result, invoiceSha256};
  // Stage only reviewed files. Never reuse a populated publish directory.
  const base = resolve(root, 'dist');
  fs.mkdirSync(base, {recursive: true});
  assert(fs.lstatSync(base).isDirectory());
  const target = resolve(base, 'review-invoice');
  const previous = fs.lstatSync(target, {throwIfNoEntry: false});
  if (previous) assert(previous.isDirectory());
  const out = fs.mkdtempSync(resolve(base, '.invoice-preview-'));
  for (const name of ['index.html', 'demo.js', 'style.css']) {
    fs.writeFileSync(resolve(out, name), asset('scripts/staging/invoice-demo/' + name));
  }
  fs.mkdirSync(resolve(out, 'js'));
  fs.writeFileSync(resolve(out, 'js/foundations-pricing.js'), asset('js/foundations-pricing.js'));
  fs.mkdirSync(resolve(out, 'portal'));
  fs.writeFileSync(resolve(out, modulePath), invoice);
  fs.writeFileSync(resolve(out, 'invoice-proof.json'), JSON.stringify(proof) + '\n');
  fs.writeFileSync(resolve(out, '_headers'), [
    '/*', '  Cache-Control: no-store', '  X-Robots-Tag: noindex, nofollow',
    "  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'", ''
  ].join('\n'));
  if (previous) {
    const cache = resolve(root, '.netlify');
    fs.mkdirSync(cache, {recursive: true});
    assert(fs.lstatSync(cache).isDirectory());
    fs.renameSync(target, resolve(fs.mkdtempSync(resolve(cache, 'old-invoice-')), 'files'));
  }
  fs.renameSync(out, target);
  console.log(result.passed + ' synthetic invoice checks passed across all four CAD prices.');
}

build().catch(() => {
  console.error('Invoice preview failed. Check the offline suite, revision and static assets.');
  process.exitCode = 1;
});
