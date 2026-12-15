'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const exec = require('node:util').promisify(require('node:child_process').execFile);
const base = 'https://deploy-preview-342--revitalizedacademy.netlify.app';
const project = 'ferlxtisjxdvkjkgkqiy';
const cases = ['modules', 'recipes', 'mission', 'health'];

function guard(env) {
  const refs = ['codex/rva-justyn-basecamp-20261214','pull/342/head','refs/pull/342/head'];
  assert(env.NETLIFY==='true' && env.CONTEXT==='deploy-preview' && env.REVIEW_ID==='342');
  assert(env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' && refs.includes(env.HEAD || env.BRANCH));
  assert(env.DEPLOY_PRIME_URL===base);
  const spec = JSON.parse(env.RVA342_ACCEPTANCE);
  assert(/^[a-f0-9]{40}$/.test(spec.sha) && spec.sha===env.COMMIT_REF);
  assert(Array.isArray(spec.cases) && spec.cases.length && spec.cases.length===new Set(spec.cases).size);
  assert(spec.cases.every(c=>cases.includes(c) && typeof spec.links[c]==='string' && /^[\w.-]+$/.test(spec.links[c])));
  for (const role of ['member','owner']) {
    const needsLogin=spec.cases.some(c=>c==='modules'||(role==='owner'?c==='mission':c!=='mission'));
    if (needsLogin) assert(typeof spec[role]==='string' && /^[a-f0-9]{32,128}$/.test(spec[role]));
  }
  return spec;
}
async function run(env) {
  const spec = guard(env);
  const check = await fetch(base+'/justyn-preview-build.json',{redirect:'error',cache:'no-store'});
  const build = await check.json();
  assert(check.ok && build.commit===spec.sha && build.projectRef===project);
  const dir = await fs.mkdtemp(path.join(os.tmpdir(),'rva342-'));
  const clean = {PATH:env.PATH,HOME:dir,TMPDIR:dir,LANG:'C.UTF-8',TZ:'UTC',CI:'true'};
  const command = (file,args,timeout) => exec(file,args,{cwd:dir,env:clean,timeout,maxBuffer:1024*1024});
  try {
    await command('npm',['install','--prefix',dir,'--ignore-scripts','--no-save','--no-audit','--no-fund',
      'playwright-core@1.56.1','@sparticuz/chromium@141.0.0'],80000);
    for (const file of ['runner', ...spec.cases]) {
      await fs.copyFile(path.join(__dirname,file+'.cjs'),path.join(dir,file+'.cjs'));
    }
    await fs.writeFile(path.join(dir,'input.json'),JSON.stringify(spec),{mode:0o600,flag:'wx'});
    const result = await command(process.execPath,['runner.cjs'],480000).catch(error=>error);
    for (const line of (result.stdout||'').split('\n')) {
      if (/^(modules|recipes|mission|health|browser) (pass|fail|ready|uploaded|upload-error|login-error)$/.test(line)) console.log(line);
    }
    if (result.code) throw Error('Check private TEST walkthrough results');
  } finally {
    await fs.rm(dir,{recursive:true,force:true});
  }
}
module.exports={run,guard};
