'use strict';
const {run} = require('node:test');
const {resolve} = require('node:path');
const {mkdirSync, lstatSync, readdirSync, writeFileSync} = require('node:fs');
const {strict:assert} = require('node:assert');

// One process, no subprocess configuration, no card entry or server access.
const block = () => { throw Error('Network disabled during synthetic checks'); };
require('node:net').Socket.prototype.connect = block;
globalThis.fetch = block;

async function build() {
  const root = resolve(__dirname,'../../..');
  const commit = process.argv[2];
  if (commit !== undefined) assert.match(commit,/^[0-9a-f]{40}$/);
  const suites = ['managed-cad', 'managed-cad-http', 'managed-cad-page'];
  const results = run({files:suites.map(f=>resolve(root,'tests/'+f+'.test.mjs')),
    isolation:'none', concurrency:1, timeout:60000});
  let summary;
  for await (const {type,data} of results) {
    if (type === 'test:summary' && !data.file) summary = data;
  }
  assert(summary?.success, 'Offline checks failed');
  const {tests,passed,failed,skipped,cancelled,todo} = summary.counts;
  assert(tests >= 31 && passed === tests && failed+skipped+cancelled+todo === 0);
  const name = 'renewals-proof.json';
  const out = resolve(root,'dist/managed-renewals');
  for (const dir of [resolve(root,'dist'),out]) {
    mkdirSync(dir,{recursive:true});
    assert(!lstatSync(dir).isSymbolicLink());
  }
  assert(readdirSync(out,{withFileTypes:true}).every(entry=>entry.isFile() &&
    [name,'index.html','_headers'].includes(entry.name)), 'Unexpected preview files');
  writeFileSync(resolve(out,name),JSON.stringify({synthetic:true,tests,passed,failed,commit})+'\n');
  writeFileSync(resolve(out,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta name="robots" content="noindex,nofollow"><title>Managed renewal checks</title><main><h1>Managed renewal checks</h1>'+
    '<p>'+passed+' of '+tests+' synthetic checks passed. No money moved and no messages were sent.</p>'+
    '<a href="/'+name+'">View the counts and source commit</a></main></html>');
  writeFileSync(resolve(out,'_headers'),"/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'\n");
  console.log(passed+' offline checks passed.');
}
if (require.main === module) build().catch(()=>{
  console.error('Static preview failed. Run the synthetic suites locally for details.');
  process.exitCode=1;
});
