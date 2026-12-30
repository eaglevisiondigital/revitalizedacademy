// Runs strictly after the existing static CAD review. Only this preview's function imports the result.
import {strict as assert} from 'node:assert';
import {readFileSync,writeFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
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
const review=JSON.parse(readFileSync('dist/cad24/review.json','utf8'));
for(const k of ['review','commit','deploy'])assert.equal(stamp[k],review[k]);
for(const k of ['gatewayConnected','collectionEnabled','ledgerWrites'])assert.equal(review[k],false);
assert.deepEqual(readdirSync(file('functions')),['foundations-471.mjs']);
const css=read('review.css');
assert.doesNotMatch(css,/<|@import|url\(/i);
writeFileSync(file('generated.mjs'),'export const stamp='+JSON.stringify(stamp)+',css='+JSON.stringify(css)+';\n');
execFileSync(process.execPath,['--require','./scripts/staging/managed-setup/offline.cjs','--test',
  'scripts/staging/cad24/foundations/issuer.test.mjs'],{env:{TZ:'UTC'},stdio:'inherit',timeout:30000});
