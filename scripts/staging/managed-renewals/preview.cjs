'use strict';
const {spawnSync} = require('node:child_process');
const {mkdirSync,writeFileSync,lstatSync,readdirSync} = require('node:fs');
const {Socket} = require('node:net');

// The test process and every test file preload this guard. No hosted requests,
// environment credentials, session or provider details enter the proof.
if (require.main !== module) {
  const deny = () => { throw Error('Network disabled for the renewal preview'); };
  Socket.prototype.connect = deny;
  globalThis.fetch = deny;
} else {
  const result = spawnSync(process.execPath, [
    '--require',__filename,'--test','--test-concurrency=1','--test-reporter=tap',
    'tests/managed-cad.test.mjs', 'tests/managed-cad-page.test.mjs',
  ],{encoding:'utf8',env:{PATH:process.env.PATH,TZ:'UTC',LANG:'en_US.UTF-8'},timeout:60000});
  const count = name => Number(result.stdout?.match(new RegExp('^# '+name+' ([0-9]+)$','m'))?.[1]);
  const tests = count('tests'), passed = count('pass'), failed = count('fail');
  if (result.status !== 0 || !(tests >= 23) || tests !== passed || failed !== 0) {
    throw Error('Offline renewal checks failed');
  }
  const out = 'dist/managed-renewals';
  const allowed = ['renewals-proof.json','index.html','_headers'];
  for (const dir of ['dist',out]) {
    mkdirSync(dir,{recursive:true});
    if (lstatSync(dir).isSymbolicLink()) throw Error('Invalid preview directory');
  }
  if (readdirSync(out,{withFileTypes:true}).some(item=>!item.isFile() || !allowed.includes(item.name))) {
    throw Error('Unexpected preview files');
  }
  if (count('cancelled')+count('skipped')+count('todo')!==0) throw Error('Incomplete test run');
  const proof = {synthetic:true,tests,passed,failed};
  if (process.argv[2] !== undefined) {
    if (!/^[0-9a-f]{40}$/.test(process.argv[2])) throw Error('Invalid preview commit');
    proof.commit=process.argv[2];
  }
  writeFileSync(out+'/renewals-proof.json',JSON.stringify(proof)+'\n');
  writeFileSync(out+'/index.html','<!doctype html><html lang="en"><meta charset="utf-8">'+
    '<meta name="robots" content="noindex,nofollow"><title>Managed renewal checks</title>'+
    '<h1>Managed renewal checks</h1><p>'+passed+' of '+tests+' synthetic checks passed.</p>'+
    '<p>No payment service or database was contacted. Collection and scheduling are disabled on this preview.</p>'+
    '<a href="/renewals-proof.json">View the counts and source commit</a></html>');
  writeFileSync(out+'/_headers',"/*\n  Cache-Control: no-store\n  X-Robots-Tag: noindex, nofollow\n  Content-Security-Policy: default-src 'none'; frame-ancestors 'none'\n");
  console.log(passed+' synthetic checks passed.');
}
