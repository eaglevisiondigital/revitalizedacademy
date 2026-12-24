'use strict';
const {spawnSync}=require('node:child_process');
const {join,resolve}=require('node:path');
const {mkdirSync,writeFileSync}=require('node:fs');
const root=resolve(__dirname,'../../..');

// This isolated preview builds a static test result. No app assets, logs,
// fixture data, host configuration, tokens or functions are published.
function run(out) {
  const suites=['tests/gift-live.test.mjs','tests/gift-workflow.test.mjs','tests/billing-mail-production.cjs'];
  const r=spawnSync(process.execPath,['--require',join(__dirname,'offline.cjs'),'--test',
    '--test-reporter=tap',...suites],{cwd:root,env:{},encoding:'utf8',timeout:90000});
  const count=label=>Number(r.stdout?.match(new RegExp('^# '+label+' (\\d+)$','m'))?.[1]);
  const total=count('tests');
  if (r.error || r.status!==0 || !(total>0) || count('pass')!==total ||
      count('skipped')!==0 || count('cancelled')!==0 || count('todo')!==0 || count('fail')!==0) {
    throw Error('Gift acceptance failed. Run the synthetic suites locally for details.');
  }
  // An existing directory could contain site files. Never mix outputs.
  mkdirSync(out);
  const summary={scope:'Synthetic gift and billing checks',passed:total,failed:0};
  writeFileSync(join(out,'gift-acceptance.json'),JSON.stringify(summary)+'\n');
  writeFileSync(join(out,'index.html'),`<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">
<title>Gift workflow checks</title></head><body><main><h1>Synthetic gift and billing checks</h1>
<p>${total} passed. No payments or messages were sent.</p>
<a href="/gift-acceptance.json">View the test counts</a></main></body></html>`);
  console.log(JSON.stringify(summary));
}
if(require.main===module) run(join(root,'dist'));
module.exports={run};
