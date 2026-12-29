import {strict as assert} from 'node:assert';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,realpathSync,readdirSync,mkdirSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {checkContext,missingEvidence,target,items} from './policy.mjs';
import {review} from './preview/review.mjs';
import {catalog} from './preview/terms.mjs';
import {checkCadInvoiceTerms} from '../../../netlify/functions/_shared/production-billing.mjs';
const context=checkContext(process.argv.slice(2));
const root=fileURLToPath(new URL('.',import.meta.url));
const dest=resolve('dist/cad24');
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const route=JSON.parse(readFileSync(resolve(root,'observed.json'),'utf8'));
assert.equal(route.project,target.project);
assert.equal(route.ledger,'sandbox');
assert.equal(route.name,'CA_NMI');
assert.equal(route.currency,'CAD');
assert.deepEqual(route.plans,catalog.map(p=>[p.cents,p.months]));
const missing=missingEvidence({route},context,Date.now());
assert.ok(missing.includes('merchant binding') && missing.includes('status') && missing.includes('profile'));
// Exercise the repository's real price/period checker, excluding both legacy tiers.
const codes=['monthly_99','3_month','6_month','annual'];
catalog.filter(p=>!p.legacy).forEach((plan,i)=>{
  const terms={plan_code:'holistic_foundations_'+codes[i],amount_cents:plan.cents,
    billing_cadence:'monthly',billing_interval_months:plan.months,commitment_months:Math.max(3,plan.months)};
  checkCadInvoiceTerms(terms);
  assert.throws(()=>checkCadInvoiceTerms({...terms,amount_cents:plan.cents+1}));
});
const files=['calendar','policy','review','terms','workflows'].map(n=>resolve(root,'tests',n+'.test.mjs'));
const report=execFileSync(process.execPath,['--require',resolve(root,'../managed-setup/offline.cjs'),
  '--test','--test-reporter=tap',...files],{encoding:'utf8',timeout:90000,env:{TZ:'UTC'}});
for(const k of ['pass','tests','fail','skipped','todo','cancelled']){
  const count=report.split('\n').find(s=>s.startsWith('# '+k+' '));
  assert.equal(count,'# '+k+' '+(['pass','tests'].includes(k)?127:0));
}
const lines=items.map(id=>review(id));
const allow=['_headers','app.mjs','calendar.mjs','index.html','invoice.mjs','review.css','review.mjs','terms.mjs','workflows.mjs'];
assert.deepEqual(readdirSync(resolve(root,'preview')).sort(),allow);
const hashes={};
mkdirSync(dest,{recursive:true});
for(const name of allow){
  const src=resolve(root,'preview',name);
  assert.equal(realpathSync(src),src);
  const bytes=readFileSync(src);
  assert.doesNotMatch(bytes.toString(),/https?:\/\/|\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|<form\b/i);
  hashes[name]=sha(bytes);
  writeFileSync(resolve(dest,name),bytes,{flag:'wx'});
}
const evidence={...context,tests:127,catalogComparisons:4,policySha256:sha(JSON.stringify(target)),
  ledgerSnapshotSha256:sha(JSON.stringify(route)),ledgerObservedAt:route.observed,
  modeRequired:'enabled',gatewayConnected:false,collectionEnabled:false,ledgerWrites:false,
  results:lines.map(row=>({id:row.id,kind:row.kind,sha256:sha(JSON.stringify(row)),merchantProven:false})),hashes};
writeFileSync(resolve(dest,'review.json'),JSON.stringify(evidence,null,2)+'\n',{flag:'wx'});
assert.deepEqual(readdirSync(dest).sort(),[...allow,'review.json'].sort());
console.log('24 item previews, 127 disconnected tests, four current invoice prices. Merchant calls and writes disabled.');
