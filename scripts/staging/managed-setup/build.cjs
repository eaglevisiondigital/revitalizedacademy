// Isolated preview: run synthetic checks before publishing a static test summary only.
'use strict';
const {spawnSync}=require('node:child_process');
const {mkdirSync,readdirSync,lstatSync,writeFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {strict:assert}=require('node:assert');
const root=resolve(__dirname,'../../..');
const suites=['managed-cad-setup','managed-cad','managed-cad-http'];
const run=spawnSync(process.execPath,['--require',resolve(__dirname,'offline.cjs'),
  '--test','--test-concurrency=1','--test-reporter=tap',...suites.map(x=>'tests/'+x+'.test.mjs')],{
  cwd:root,encoding:'utf8',timeout:90000,env:{PATH:process.env.PATH,TZ:'UTC',LANG:'en_US.UTF-8'},
});
if(run.error)throw run.error;
assert.equal(run.status,0,'Managed schedule synthetic checks failed');
const count=label=>Number(run.stdout.match(new RegExp('^# '+label+' (\\d+)$','m'))?.[1]);
const result={synthetic:true,tests:count('tests'),passed:count('pass'),failed:count('fail')};
assert(result.tests>=27 && result.tests===result.passed && result.failed===0);
// A branch alias can point to a previous success after a failed deploy.
if (process.argv[2] !== undefined) {
  assert.match(process.argv[2],/^[0-9a-f]{40}$/);
  result.commit=process.argv[2];
}
assert.equal(count('cancelled') + count('skipped') + count('todo'),0);
const output=resolve(root,'dist/managed-setup');
mkdirSync(resolve(root,'dist'),{recursive:true});
assert(!lstatSync(resolve(root,'dist')).isSymbolicLink());
mkdirSync(output,{recursive:true});
assert(!lstatSync(output).isSymbolicLink());
const artifact='managed-setup-checks.json';
assert(readdirSync(output,{withFileTypes:true}).every(entry=>entry.isFile() && [artifact,'index.html'].includes(entry.name)),
  'A synthetic preview requires a dedicated output directory');
writeFileSync(resolve(output,artifact),JSON.stringify(result)+'\n');
writeFileSync(resolve(output,'index.html'),`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="robots" content="noindex,nofollow"><title>Managed subscription checks</title>
<main><h1>Managed subscription setup</h1>
<p>${result.passed} of ${result.tests} synthetic checks passed.</p>
<p>No payments, subscriptions or emails were created.</p>
<a href="/managed-setup-checks.json">View the counts and source commit</a></main></html>`);
console.log('Synthetic managed schedule checks passed:',result.passed);
