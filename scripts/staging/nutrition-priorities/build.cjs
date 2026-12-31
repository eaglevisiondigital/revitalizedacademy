'use strict';
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {resolve}=require('../../../js/environment.js');
const projectRef='ferlxtisjxdvkjkgkqiy';
const supabaseUrl='https://'+projectRef+'.supabase.co';
const suffix='--revitalizedacademy.netlify.app';
const branch='codex/rva-nutrition-priorities-20261230';
const root=path.resolve(__dirname,'../../..');

function preview(env,out) {
  assert(env.CONTEXT==='deploy-preview' && env.NETLIFY==='true' && env.SITE_ID==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert.equal(env.REVIEW_ID,'473');
  const refs=[branch,'pull/473/head','refs/pull/473/head'];
  assert([env.HEAD,env.BRANCH].some(ref=>refs.includes(ref)));
  assert(/^[0-9a-f]{24}$/.test(env.DEPLOY_ID));
  assert.equal(env.DEPLOY_PRIME_URL,'https://deploy-preview-'+env.REVIEW_ID+suffix);
  assert.equal(env.DEPLOY_URL,'https://'+env.DEPLOY_ID+suffix);
  return build(env.DEPLOY_PRIME_URL,env.DEPLOY_URL,env.COMMIT_REF,out,env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
}
function build(origin,alt,commit,out,supabaseKey) {
  const local=origin==='http://127.0.0.1:4197';
  assert(local || /^https:\/\/deploy-preview-[1-9]\d*--revitalizedacademy\.netlify\.app$/.test(origin));
  assert(/^[a-f0-9]{40}$/.test(commit) && /^sb_publishable_[A-Za-z0-9_-]+$/.test(supabaseKey));
  const config=resolve({appOrigin:origin,fallbackOrigins:alt?[alt]:[],environment:local?'local':'staging',supabaseKey,supabaseUrl,paymentMode:'synthetic'});
  const read=file=>{
    const name=path.join(root,file);
    assert.equal(fs.realpathSync(name),name);
    return fs.readFileSync(name);
  };
  const write=(file,data)=>{
    const name=path.join(out,file);
    fs.mkdirSync(path.dirname(name),{recursive:true});
    fs.writeFileSync(name,data,{flag:'wx'});
  };
  const allowed=require('../../../config/public-files.json');
  const files=new Set(['js/environment.js','js/diary-preferences.js','js/foundations-pricing.js',
    'member/navigation/member-dock.js','member/navigation/member-dock.css','member/navigation/local-day.js',
    'member/recipe-photography.js','member/client-meal-photo.js','member/index.html',
    'portal/portal-nutrition-review.js','portal/portal-coach-meals.js','portal/portal-wellness.css',
    'css/review-standard.css','assets/images/revitalized-logo-dark-approved-v69.png',
    'assets/images/revitalized-icon-approved.png',...allowed.filter(p=>/^member\/nutrition\/|^assets\/fonts\/noto-sans\//.test(p))]);
  for(const file of files) {
    if (file==='member/index.html') continue;
    const contents=read(file);
    write(file,file.endsWith('.html')?contents.toString().replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/@supabase\/supabase-js@2\.57\.4\/dist\/umd\/supabase(?:\.min)?\.js/g,'/js/supabase.min.js'):contents);
  }
  write('js/supabase.min.js',read('node_modules/@supabase/supabase-js/dist/umd/supabase.js'));
  write('runtime-config.js','window.RVA_PUBLIC_CONFIG = '+JSON.stringify(config)+';\nwindow.RVA_DIARY_TEST = true;\n');
  const dependencies='<script src="/runtime-config.js"></script><script src="/js/environment.js"></script><script src="/js/supabase.min.js"></script>';
  const base='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+dependencies;
  write('member/index.html',base+'<title>Nutrition preview</title></head><body><main><a href="/member/nutrition/">Diary</a> <a href="/portal/">Coach</a></main></body></html>');
  const source=read('portal/index.html').toString();
  const panel=source.slice(source.indexOf('<section id="client-nutrition-review-section"'),source.indexOf('<section id="client-learning-section"'));
  assert(panel.includes('id="client-nutrition-targets"') && !panel.includes('<script'));
  write('portal/index.html',base+'<title>Client nutrition</title><link rel="stylesheet" href="/portal/portal-wellness.css"><link rel="stylesheet" href="/portal/coach.css"></head>'+
    '<body><main><h1>Client nutrition</h1><p id="coach-status" role="status">Checking access…</p><button id="open-diary" hidden>Open TEST client</button>'+
    panel+'</main><script src="/portal/coach.js"></script><script src="/js/diary-preferences.js"></script><script src="/portal/portal-coach-meals.js"></script><script src="/portal/portal-nutrition-review.js"></script></body></html>');
  for (const f of ['coach.css','coach.js']) write('portal/'+f,read('scripts/staging/nutrition-priorities/'+f));
  write('tracking-build.json',JSON.stringify({projectRef,commit})+'\n');
  write('_redirects','/ /member/ 302\n');
  write('_headers', "/*\n  X-Robots-Tag: noindex, nofollow, noarchive\n  Cache-Control: no-store\n  Content-Security-Policy: default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; connect-src 'self' "+supabaseUrl+"; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'\n");
}
if(require.main===module) {
  assert.equal(process.argv[2],'--preview');
  preview(process.env,path.join(root,'dist','nutrition-preview'));
}
module.exports={build,preview};
