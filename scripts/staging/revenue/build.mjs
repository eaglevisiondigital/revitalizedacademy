import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';
import * as fs from 'node:fs';
import {hash} from 'node:crypto';

const [commit,deploy,context,review,branch,site]=process.argv.slice(2);
assert.equal(context,'deploy-preview');
assert.equal(branch,'codex/rva-founder-revenue-test-20261226');
assert.equal(site,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
assert.match(review,/^[1-9][0-9]{2,5}$/);
assert.match(commit,/^[a-f0-9]{40}$/);
assert.match(deploy,/^[a-f0-9]{24}$/);
const root='scripts/staging/revenue';
assert.deepEqual(fs.readdirSync(root+'/functions'),['revenue.mjs']);
assert.deepEqual(fs.readdirSync('scripts/staging/library-preview/empty'),['.gitkeep']);
execFileSync(process.execPath,['--test',root+'/server.test.mjs',root+'/ui/ui.test.cjs'],{stdio:'inherit'});
const base=resolve('dist');
fs.mkdirSync(base,{recursive:true});
assert.equal(fs.realpathSync(base),base);
const tmp=fs.mkdtempSync(base+'/.rev26-');
const files={};
function copy(from,to){
  assert.equal(fs.realpathSync(from),resolve(from));
  const bytes=fs.readFileSync(from);
  if(!to.endsWith('.png'))assert(!/\b(?:nmi|stripe|paypal|merchant|processor|gateway|supabase|revenue26|apikey|api_key|service_role|vault|elavon)\b|RVA_|@revenue-test\.invalid\s*:/i.test(bytes.toString()));
  files[to]=hash('sha256',bytes);
  fs.mkdirSync(resolve(tmp,to,'..'),{recursive:true});
  fs.writeFileSync(resolve(tmp,to),bytes);
}
for(const name of ['index.html','report.css','report.js'])copy(root+'/ui/'+name,'portal/revenue/'+name);
const logo='assets/images/revitalized-logo-dark-approved-v69.png';
copy(logo,logo);
fs.writeFileSync(tmp+'/_headers',`/*
  Cache-Control: private, no-store
  X-Robots-Tag: noindex,nofollow,noarchive
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; form-action 'none'; frame-ancestors 'none'; base-uri 'none'
`);
const dest=base+'/revenue26';
if(fs.existsSync(dest)){
  assert(fs.lstatSync(dest).isDirectory());
  fs.renameSync(dest,fs.mkdtempSync(base+'/.prior-revenue-')+'/files');
}
fs.renameSync(tmp,dest);
console.log('Isolated TEST build',commit,review,Object.keys(files).length,'assets');
