import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import {resolve,dirname} from 'node:path';
import {hash} from 'node:crypto';
import {run} from 'node:test';
import '../managed-setup/offline.cjs';
import {assertPreviewBoundary} from './academy/preview-boundary.mjs';

const [commit,deploy,context,review,branch,site]=process.argv.slice(2);
assert.equal(context,'deploy-preview');
assert.equal(review,'456');
assert.equal(branch,'codex/rva-recovery-test-20261226');
assert.equal(site,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
assert.match(commit,/^[0-9a-f]{40}$/);
assert.match(deploy,/^[0-9a-f]{24}$/);
const root='scripts/staging/recovery';
const files=['tests/managed-cad.test.mjs','tests/managed-cad-page.test.mjs',
  'tests/managed-cad-http.test.mjs','tests/managed-cad-setup.test.mjs',
  root+'/check/boundary.test.mjs',root+'/gateway.test.mjs',root+'/server.test.mjs',root+'/ui/ui.test.cjs',root+'/academy/guard.test.mjs'];
const stream=run({files:files.map(f=>resolve(f)),isolation:'none',concurrency:1,timeout:60000});
let summary;
for await(const {type,data} of stream) {
  if(type==='test:fail') console.error('Offline check failed',data.testNumber);
  if(type==='test:summary'&&!data.file) summary=data;
}
assert(summary?.success&&summary.counts.passed>39&&summary.counts.tests===summary.counts.passed);
const base=resolve('dist');
fs.mkdirSync(base,{recursive:true});
assert.equal(fs.realpathSync(base),base);
const temp=fs.mkdtempSync(base+'/.recovery456-');
const assets={};
function copy(name,src=name){
  assert.equal(fs.realpathSync(src),resolve(src));
  const buf=fs.readFileSync(src);
  assets[name]=hash('sha256',buf);
  fs.mkdirSync(dirname(temp+'/'+name),{recursive:true});
  fs.writeFileSync(temp+'/'+name,buf);
}
for(const page of ['member/billing','portal/membership-billing']) copy(page+'/index.html', root+'/ui/index.html');
for(const f of ['recovery.css','recovery.js']) copy('recovery-ui/'+f,root+'/ui/'+f);
copy('pay/nmi-card.js');
copy('assets/images/revitalized-logo-dark-approved-v69.png');
fs.writeFileSync(temp+'/_headers',`/*
  Cache-Control: private, no-store
  X-Content-Type-Options: nosniff
  Referrer-Policy: same-origin
  X-Robots-Tag: noindex,nofollow
  Content-Security-Policy: default-src 'none'; script-src 'self' https://secure.nmi.com; frame-src https://secure.nmi.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://secure.nmi.com; img-src 'self'; object-src 'none'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'
`);
fs.writeFileSync(temp+'/recovery-proof.json',JSON.stringify({commit,deploy,review,synthetic:true,
  offlinePassed:summary.counts.passed,assets})+'\n');
assertPreviewBoundary(temp);
const dest=base+'/recovery456';
if(fs.existsSync(dest)){
  assert(fs.lstatSync(dest).isDirectory());
  fs.renameSync(dest,fs.mkdtempSync(base+'/.old456-')+'/files');
}
fs.renameSync(temp,dest);
console.log(summary.counts.passed,'offline checks passed for TEST review',review);
