// Runs strictly after the existing static CAD review. Only this preview's function imports the result.
import {strict as assert} from 'node:assert';
import {readFileSync,writeFileSync,readdirSync,mkdirSync,copyFileSync,existsSync,lstatSync,renameSync,mkdtempSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {programs,sha} from './staff-catalog.mjs';
import {publicSetting} from './staff-auth.mjs';
import {namespace} from './staff-route.mjs';
import {checkContext,target} from '../policy.mjs';
const file=name=>new URL(name,import.meta.url);
const read=name=>readFileSync(file(name),'utf8');
const stamp=checkContext(process.argv.slice(2));
assert.equal(stamp.review,'471');
const route=JSON.parse(read('../observed.json'));
assert.equal(route.project,target.project);
assert.equal(route.ledger,'sandbox');
assert.equal(route.cadVerified,false);
assert.equal(route.paymentEnabled,false);
// A restored Netlify cache must not overlay files onto the new static review.
if(existsSync('dist/cad24')){
  for(const name of ['dist','dist/cad24']){
    assert.equal(lstatSync(name).isDirectory(),true);
  }
  mkdirSync('.netlify',{recursive:true});
  assert.equal(lstatSync('.netlify').isDirectory(),true);
  renameSync('dist/cad24',mkdtempSync('.netlify/old-cad24-')+'/review');
}
await import('../build.mjs');
const review=JSON.parse(readFileSync('dist/cad24/review.json','utf8'));
for(const k of ['review','commit','deploy'])assert.equal(stamp[k],review[k]);
for(const k of ['gatewayConnected','collectionEnabled','ledgerWrites'])assert.equal(review[k],false);
const sub='functions/_private/';
mkdirSync(file(sub),{recursive:true});
assert.deepEqual(readdirSync(file('functions')).sort(),['_private','foundations-471.mjs','foundations-checkout-471.mjs','staff-payment-471.mjs','staff-receipt-471.mjs']);
assert.equal(lstatSync(file(sub)).isDirectory(),true);
// As in the invoice preview, the bundle imports only its own reviewed server files.
const modules=['issuer.mjs','enrollment.mjs','page.mjs','product.mjs','sample.mjs','answers.mjs','staff-catalog.mjs','staff-page.mjs','staff-route.mjs','staff-manual.mjs','staff-auth.mjs'];
for(const name of modules)copyFileSync(file(name),file(sub+name));
const css=read('review.css');
assert.doesNotMatch(css,/<|@import|url\(/i);
const seeded=JSON.parse(readFileSync('config/staging-seeds.json','utf8')).programs.map(p=>p.program_code);
assert.deepEqual([...programs].sort(),seeded.sort());
// The synthetic staff exercise lives only in this build. No real login,
// API credential or public staff bootstrap route is involved.
mkdirSync('.netlify',{recursive:true});
assert.equal(lstatSync('.netlify').isDirectory(),true);
const attest=randomUUID();
const admission=sha([namespace,stamp.deploy,stamp.commit,attest]);
const handshake='.netlify/fixture-'+stamp.deploy;
if(existsSync(handshake))assert.equal(lstatSync(handshake).isFile(),true);
writeFileSync(handshake,attest,{mode:0o600});
// A deploy preview can have build-only public configuration. Scope the
// validated browser setting to the two server-side TEST handlers only.
const portalPublic=publicSetting(process.env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
writeFileSync(file(sub+'generated.mjs'),'export const stamp='+JSON.stringify(stamp)+',admission='+JSON.stringify(admission)+',portalPublic='+JSON.stringify(portalPublic)+',css='+JSON.stringify(css)+';\n');
assert.deepEqual(readdirSync(file(sub)).sort(),[...modules,'generated.mjs'].sort());
execFileSync(process.execPath,['--require','./scripts/staging/managed-setup/offline.cjs','--test',
  'scripts/staging/cad24/foundations/issuer.test.mjs','scripts/staging/cad24/foundations/staff.test.mjs',
  'scripts/staging/cad24/foundations/manual-catalog.test.mjs'],{env:{TZ:'UTC'},stdio:'inherit',timeout:30000});
