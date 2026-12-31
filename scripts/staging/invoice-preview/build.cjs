'use strict';
const assert = require('node:assert/strict');
const {createHash, randomBytes} = require('node:crypto');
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
  const [commit, deploy, context, review, branch, site] = process.argv.slice(2);
  assert.equal(context,'deploy-preview');
  assert.equal(review,'455');
  assert.equal(branch,'codex/rva-enrollment-invoice-20261224');
  assert.equal(site,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.match(commit, /^[0-9a-f]{40}$/);
  assert.match(deploy, /^[0-9a-f]{24}$/);
  const invoice = asset(modulePath);
  const result = await checks();
  assert(invoice.equals(asset(modulePath)));
  const invoiceSha256 = createHash('sha256').update(invoice).digest('hex');
  const origin = 'https://' + deploy + '--revitalizedacademy.netlify.app';
  const alias = 'https://deploy-preview-455--revitalizedacademy.netlify.app';
  // Independent per-build capabilities. The browser receives neither.
  const verifier = x=>createHash('sha256').update(x).digest('hex');
  const runner = randomBytes(32).toString('hex'), relay = randomBytes(32).toString('hex');
  const proof = {synthetic:true, commit, deploy, ...result, invoiceSha256,
    runner:verifier(runner), relay:verifier(relay)};
  fs.mkdirSync(resolve(root,'.netlify'),{recursive:true});
  fs.writeFileSync(resolve(root,'.netlify/portal455-runner'),runner,{mode:0o600});
  const server = resolve(__dirname,'functions/_private');
  fs.mkdirSync(server,{recursive:true});
  fs.writeFileSync(resolve(server,'context.mjs'),'export default '+JSON.stringify({commit,deploy,relay})+';\n',{mode:0o600});
  // No shared environment change. Restrict the isolated preview copy to the exact review.
  for(const file of ['payments','payment-invoices','payment-domain','payment-rpc','payment-gateway','production-billing']){
    let content=asset('netlify/functions/_shared/'+file+'.mjs').toString();
    if(file==='payment-rpc'){
      const pin="const previewProject = 'ferlxtisjxdvkjkgkqiy';";
      assert(content.includes(pin) && content.includes('const approved = origin ==='));
      content=content.replace(pin,"const previewProject = 'nqijwrtgnivvkocwqkmh';")
        .replace('const approved = origin ===', "const approved = alias === '"+alias+"' && immutable === '"+origin+"' && origin ===");
    }
    fs.writeFileSync(resolve(server,file+'.mjs'),content);
  }
  for(const [file,names] of Object.entries({'payment-receipts':['deliverPaymentReceipt'],
      'billing-mail':['sendBillingEmail'],nmi:['validNmiToken','nmiGateway'],'nmi-outcomes':['recordNmiOutcome']})){
    fs.writeFileSync(resolve(server,file+'.mjs'), names.map(n=>"export function "+n+"(){throw Error('disabled')}").join('\n'));
  }
  // Stage only reviewed files. Never reuse a populated publish directory.
  const base = resolve(root, 'dist');
  fs.mkdirSync(base, {recursive: true});
  assert(fs.lstatSync(base).isDirectory());
  const target = resolve(base, 'review-invoice');
  const previous = fs.lstatSync(target, {throwIfNoEntry: false});
  if (previous) assert(previous.isDirectory());
  const out = fs.mkdtempSync(resolve(base, '.invoice-preview-'));
  require('./portal-build.cjs').stage(root,out,origin,alias);
  assert(fs.readFileSync(resolve(out,modulePath)).equals(invoice));
  fs.writeFileSync(resolve(out,'_redirects'),'/ /portal/ 302\n');
  fs.writeFileSync(resolve(out, 'invoice-proof.json'), JSON.stringify(proof) + '\n');
  fs.writeFileSync(resolve(out, '_headers'), [
    '/*', '  Cache-Control: no-store', '  X-Robots-Tag: noindex, nofollow',
    "  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'", ''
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
