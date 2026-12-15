'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const {roundTwoDraft} = require('../config.cjs');
const alias = 'https://deploy-preview-343--revitalizedacademy.netlify.app';
const project = 'ferlxtisjxdvkjkgkqiy';
const cases = ['booking', 'challenges', 'dashboard', 'tasks'];

function guard(env) {
  const refs = ['codex/justyn-round2-20261214','pull/343/head','refs/pull/343/head'];
  assert(env.NETLIFY==='true' && env.CONTEXT==='deploy-preview' && (env.REVIEW_ID==='343'||roundTwoDraft(env)));
  assert(env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && refs.includes(env.HEAD || env.BRANCH));
  assert(roundTwoDraft(env)||env.DEPLOY_PRIME_URL===alias);
  const spec = JSON.parse(env.RVA343_ACCEPTANCE);
  assert(/^[a-f0-9]{40}$/.test(spec.sha) && spec.sha===env.COMMIT_REF);
  assert(Array.isArray(spec.cases) && spec.cases.length && spec.cases.length===new Set(spec.cases).size);
  assert(spec.cases.every(c=>cases.includes(c) && typeof spec.links[c]==='string' && /^[\w.-]+$/.test(spec.links[c])));
  for (const role of ['member','owner']) {
    const needsLogin=role==='owner'||spec.cases.includes('challenges');
    if (needsLogin) assert(typeof spec[role]==='string' && /^[a-f0-9]{32,128}$/.test(spec[role]));
  }
  return spec;
}
async function run(env) {
  const spec = guard(env);
  const base = roundTwoDraft(env) ? env.DEPLOY_URL : alias;
  const check = await fetch(base+'/justyn-preview-build.json',{redirect:'error',cache:'no-store'});
  const build = await check.json();
  assert(check.ok && build.commit===spec.sha && build.projectRef===project);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'rva343-'));
  const clean = {PATH:env.PATH,HOME:dir,TMPDIR:dir,LANG:'C.UTF-8',TZ:'UTC',CI:'true'};
  const command = (file,args,timeout) => exec(file,args,{cwd:dir,env:clean,timeout,maxBuffer:1024*1024});
  try {
    await command('npm',['install','--prefix',dir,'--ignore-scripts','--no-save','--no-audit','--no-fund',
      'playwright-core@1.56.1','@sparticuz/chromium@141.0.0'],80000);
    for (const file of ['runner', ...spec.cases]) {
      await fs.copyFile(path.join(__dirname,file+'.cjs'),path.join(dir,file+'.cjs'));
    }
    await fs.writeFile(path.join(dir,'input.json'),JSON.stringify({...spec,base}),{mode:0o600,flag:'wx'});
    const result = await command(process.execPath,['runner.cjs'],480000).catch(error=>error);
    for (const line of (result.stdout||'').split('\n')) {
      if (/^(booking|challenges|dashboard|tasks|browser) (pass|fail|ready|uploaded|upload-error|login-error)$/.test(line)) console.log(line);
    }
    if (result.code) throw Error('Check private TEST walkthrough results');
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
}
module.exports={run,guard};
