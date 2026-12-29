'use strict';
const {run} = require('node:test');
const {resolve} = require('node:path');
const {mkdirSync, lstatSync, mkdtempSync, renameSync, readdirSync, writeFileSync} = require('node:fs');
const {strict:assert} = require('node:assert');

// One process, no subprocess configuration, no card entry or server access.
const block = () => { throw Error('Network disabled during synthetic checks'); };
require('node:net').Socket.prototype.connect = block;
globalThis.fetch = block;

async function build() {
  const root = resolve(__dirname,'../../..');
  const deploy = process.argv[3];
  if (deploy !== undefined) assert.match(deploy,/^[0-9a-f]{24}$/);
  const commit = process.argv[2];
  if (commit !== undefined) assert.match(commit,/^[0-9a-f]{40}$/);
  const suites = ['managed-cad', 'managed-cad-http', 'managed-cad-page'];
  const results = run({files:suites.map(f=>resolve(root,'tests/'+f+'.test.mjs')),
    isolation:'none', concurrency:1, timeout:60000});
  let summary;
  let firstFailure;
  for await (const {type,data} of results) {
    // Report only test ordinals, never fixture data or assertion payloads.
    if (type === 'test:fail' && firstFailure === undefined) firstFailure = data.testNumber;
    if (type === 'test:summary' && !data.file) summary = data;
  }
  if (!summary?.success) throw Error('Offline checks failed at test '+(Number.isInteger(firstFailure) ? firstFailure : 'unknown'));
  const {tests,passed,failed,skipped,cancelled,todo} = summary.counts;
  assert(tests >= 31 && passed === tests && failed+skipped+cancelled+todo === 0);
  const name = 'renewals-proof.json';
  const base = resolve(root,'dist');
  mkdirSync(base,{recursive:true});
  assert(lstatSync(base).isDirectory());
  const target = resolve(base,deploy ? 'review-451' : 'managed-renewals');
  const old = lstatSync(target,{throwIfNoEntry:false});
  if (old) assert(old.isDirectory(),'Unexpected preview files');
  // Keep any previous output outside the new publish directory. Never
  // traverse, delete or serve extra files from a restored build cache.
  const out = mkdtempSync(resolve(base,'.review-451-'));
  writeFileSync(resolve(out,name),JSON.stringify({synthetic:true,tests,passed,failed,commit})+'\n');
  writeFileSync(resolve(out,'index.html'),'<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta name="robots" content="noindex,nofollow"><title>Managed renewal checks</title><main><h1>Managed renewal checks</h1>'+
    '<p>'+passed+' of '+tests+' synthetic checks passed. No money moved and no messages were sent.</p>'+
    '<a href="/'+name+'">View the counts and source commit</a></main></html>');
  writeFileSync(resolve(out,'_headers'),"/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'\n");
  assert.deepEqual(readdirSync(out).sort(), [name,'index.html','_headers'].sort());
  if (old) {
    const cache=resolve(root,'.netlify');
    mkdirSync(cache,{recursive:true});
    assert(lstatSync(cache).isDirectory());
    renameSync(target,resolve(mkdtempSync(resolve(cache,'old-review-')),'files'));
  }
  renameSync(out,target);
  console.log(passed+' offline checks passed.');
}
if (require.main === module) build().catch(error=>{
  const reason = /^(Offline checks failed at test (?:[0-9]+|unknown)|Unexpected preview files)$/.test(error.message)
    ? error.message : 'Preview configuration or filesystem check failed';
  console.error(reason);
  process.exitCode=1;
});
