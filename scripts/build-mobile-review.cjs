'use strict';
// Preview-only assembly of the mobile and import branches for DT. No functions.
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const {resolve} = require('../js/environment.js');
const files = new Set(require('../config/mobile-review-files.json'));
const root = path.resolve(__dirname,'..');
const branch = 'codex/rva-mobile-review-20261216';
const project = 'ferlxtisjxdvkjkgkqiy';
function build(env,dist) {
  assert.equal(env.NETLIFY,'true');
  assert.equal(env.CONTEXT,'deploy-preview');
  assert.equal(env.SITE_ID,'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06');
  assert([env.HEAD,env.BRANCH].includes(branch));
  assert.equal(env.REVIEW_ID,'389');
  const origin = 'https://deploy-preview-'+env.REVIEW_ID+'--revitalizedacademy.netlify.app';
  assert.equal(env.DEPLOY_PRIME_URL,origin);
  assert.match(env.DEPLOY_URL,/^https:\/\/[a-f0-9]{24}--revitalizedacademy\.netlify\.app$/);
  assert.match(env.COMMIT_REF,/^[0-9a-f]{40}$/);
  const c = resolve({environment:'staging',supabaseUrl:'https://'+project+'.supabase.co',
    supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY,appOrigin:origin,
    paymentMode:'synthetic',fallbackOrigins:[env.DEPLOY_URL]});
  if(fs.existsSync(dist)){
    assert.equal(path.resolve(dist),path.join(root,'dist'));
    assert.equal(fs.realpathSync(dist),path.resolve(dist));
    const receipt=JSON.parse(fs.readFileSync(path.join(dist,'mobile-proof.json')));
    assert.equal(receipt.project,project);
    assert.equal(receipt.branch,branch);
    fs.renameSync(dist,path.join(fs.mkdtempSync(path.join(root,'.staging-private-mobile-')),'prior'));
  }
  const hashes={};
  const put=(file,bytes)=>{
    assert(!file.includes('..')&&!path.isAbsolute(file));
    const dest=path.join(dist,file);
    fs.mkdirSync(path.dirname(dest),{recursive:true});
    fs.writeFileSync(dest,bytes,{flag:'wx'});
    hashes[file]=createHash('sha256').update(bytes).digest('hex');
  };
  for(const file of files){
    assert(/^(assets|member|css|js|portal|previews\/wins-import)\/[\w.\/-]+\.(html|m?js|css|png|woff2|txt|webmanifest)$/.test(file));
    assert(!file.includes('..'));
    const src=path.join(root,file);
    assert.equal(fs.realpathSync(src),src);
    let bytes=fs.readFileSync(src);
    if(file.endsWith('.html')) bytes=bytes.toString().replaceAll('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js','/js/supabase.min.js');
    if(file==='portal/index.html') bytes=bytes.replace(/<(?:script [^>]*src|link [^>]*href)="([^"?]+)(?:\?[^"]*)?"[^>]*>(?:<\/script>)?/g,(tag,u)=>{
      const name=path.posix.resolve('/portal',u).slice(1);
      return files.has(name)||['runtime-config.js','js/supabase.min.js'].includes(name)?tag:'';
    });
    // The paid mission fixture is eligible only through the standard paid
    // access and dashboard RPCs. Preserve those checks on its own TEST entry.
    if(file==='member/app/index.html'){
      const shell = '/member/app/client-shell.js';
      assert.equal(bytes.split(shell).length,2);
      put('previews/paid-mission/index.html',bytes.replace(shell,'/previews/paid-mission/client-shell.js'));
    }
    if(file==='member/app/client-shell.js') put('previews/paid-mission/client-shell.js',bytes);
    // Same server-side checks for the two synthetic migration members as in previews 338 and 344.
    if(['member/walkthrough-display/page.mjs','member/app/client-shell.js','member/courses/catalog.js',
        'member/habits/habits.js','member/events/events.js','member/program-library/route.js'].includes(file)){
      bytes=bytes.toString()
        .replaceAll("'member_paid_access_allowed'","'justyn_test_member_access'")
        .replaceAll("'get_my_client_dashboard'","'justyn_test_member_dashboard'")
        .replaceAll("'sync_my_habit_checkin'","'review_sync_my_habit_checkin'")
        .replaceAll("'my_member_events'","'hhl_test_member_events'");
    }
    put(file,bytes);
  }
  require('./mobile-clock-demo.cjs')(put,files);
  require('./member-browser-sdk.cjs').bundle(put);
  put('js/supabase.min.js',fs.readFileSync(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js')));
  put('runtime-config.js','window.RVA_PUBLIC_CONFIG='+JSON.stringify(c)+';\n');
  put('_headers',`/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  Cache-Control: no-store
  Content-Security-Policy: default-src 'self'; connect-src 'self' ${c.supabaseUrl}; img-src 'self' data: blob: ${c.supabaseUrl}; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self'; form-action 'self'; object-src 'none'; base-uri 'self'; worker-src 'none'; frame-ancestors 'none'
`);
  put('_redirects','/previews/local-day/ /previews/local-day/mission/ 302\n/ /member/app/ 302\n/login /portal/ 302\n');
  put('mobile-proof.json',JSON.stringify({base:'8eded8b',branch,project,commit:env.COMMIT_REF,
    calendarSource:'8b8002d1a5d78ad83dd85e3ccc41572ce6ac870e',hashes},null,2));
  return {publicFiles:Object.keys(hashes).length,environment:c.environment,project};
}
module.exports={build,branch};
