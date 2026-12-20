'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {JSDOM} = require('jsdom');
const {build} = require('../scripts/staging/advocate-leads/build.cjs');
const key = 'sb_publishable_synthetic_test_only_123';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const origin = 'https://abcdefabcdef123456789012--revitalizedacademy.netlify.app';
const localhost = 'https://localhost:4123';
const production = 'https://revitalizedacademy.com';

function setup(t, override) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'advocate-preview-'));
  t.after(() => fs.rmSync(base, {recursive:true,force:true}));
  const out = path.join(base,'out');
  const marker = build(out,override,key);
  const read = file => fs.readFileSync(path.join(out,'public',file),'utf8');
  return {out,marker,read,lambda:require(path.join(out,'functions','advocate-office.js')).handler};
}

test('isolated build fails closed on non-draft origins, secret keys and occupied output', t => {
  const {out} = setup(t);
  for (const bad of [production,'https://revitalizedacademy.netlify.app',origin+'/',origin+'.example.invalid',
    'http://localhost:4123','https://localhost:4124','https://0123456789ABCDEF01234567--revitalizedacademy.netlify.app']) {
    assert.throws(() => build(out+'-bad',bad,key), /immutable TEST/);
  }
  assert.throws(() => build(out+'-bad',origin,'sb_secret_not_public'), /publishable/);
  assert.throws(() => build(out,origin,key),/fresh/);
});

test('preview contains only local portal dependencies and binds the immutable TEST origin', t => {
  const {read,out,marker} = setup(t);
  const dom = new JSDOM(read('portal/index.html'),{url:origin+'/portal/',runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  for (const ref of window.document.querySelectorAll('script[src],link[href],img[src],source[srcset]')) {
    const url = new URL(ref.src || ref.href || ref.srcset,window.location.href);
    assert.equal(url.origin,origin);
    assert.ok(fs.statSync(path.join(out,'public',url.pathname)).isFile());
  }
  assert.equal(fs.existsSync(path.join(out,'public/member')),false);
  assert.equal(fs.existsSync(path.join(out,'public/portal/portal-billing.js')),false);
  assert.equal(fs.existsSync(path.join(out,'public/functions')),false);
  assert.ok(window.document.querySelector('#contact-advocate-assignment'));
  assert.deepEqual(JSON.parse(read('advocate-leads-build.json')),marker);
  assert.match(read('_redirects'),/affiliate-office\/\* \/\.netlify\/functions\/advocate-office\/:splat 200!/);
  assert.ok(read('_headers').includes("connect-src 'self' "+project+";"));
  for (const file of ['portal/portal.js','portal/portal-mfa.js','portal/affiliate-office/affiliate-api-transport.mjs','runtime-config.js']) {
    assert.doesNotMatch(read(file),/voalfpxiyznnqfcqcymd|https:\/\/revitalizedacademy\.com|sb_secret/);
  }
  window.eval(read('runtime-config.js'));
  window.eval(read('js/environment.js'));
  assert.equal(window.RVA_ENV.supabaseUrl,project);
  assert.equal(window.RVA_ENV.appOrigin,origin);
  assert.equal(window.RVA_PUBLIC_CONFIG.affiliateOfficeEnabled,true);
  assert.equal(window.RVA_PUBLIC_CONFIG.affiliateReferralsEnabled,false);
  assert.equal(window.RVA_PUBLIC_CONFIG.advocateReassignment,false);
  dom.reconfigure({url:production});
  assert.throws(() => window.eval(read('runtime-config.js')), /Unexpected preview origin/);
});

test('local preview is pinned separately and cannot serve the hosted Office', async t => {
  const {lambda} = setup(t,localhost);
  const get = base => lambda({httpMethod:'GET',rawUrl:base+'/api/affiliate-office/session',headers:{}});
  assert.equal((await get(origin)).statusCode,403);
  assert.equal((await get(localhost)).statusCode,401);
});

test('the packaged staff shell starts signed out with only the lead workspaces', async t => {
  const {read} = setup(t);
  const dom = new JSDOM(read('portal/index.html'), {url:origin+'/portal/',runScripts:'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  for (const global of ['Request','Response','Headers','TextEncoder','TextDecoder','AbortController']) window[global]=globalThis[global];
  window.scrollTo = () => {};
  window.fetch = () => { throw Error('No network in packaged shell test'); };
  for (const script of window.document.querySelectorAll('script[src]')) {
    window.eval(read(new URL(script.src).pathname.slice(1)));
  }
  await new Promise(resolve=>setImmediate(resolve));
  const nav = window.document.querySelectorAll('.ra-nav-item[data-workspace]');
  assert.deepEqual(Array.from(nav, n => n.dataset.workspace),['dashboard','people','calendar']);
  assert.equal(window.RA_PORTAL.currentUserId(),null);
  assert.ok(window.document.getElementById('contact-advocate-assignment').hidden);
});

test('ZIP handler verifies identity at TEST and uses Office RPC on original and rewritten paths', async t => {
  const {lambda} = setup(t);
  const id='aaaa0000-0000-4000-8000-000000000000';
  const claims = {sub:id,iss:project+'/auth/v1',aud:'authenticated',role:'authenticated',exp:Date.now()/1000+600};
  const authorization='Bearer h.'+Buffer.from(JSON.stringify(claims)).toString('base64url')+'.s';
  const calls = [];
  t.mock.method(globalThis,'fetch',async (url,init) => {
    calls.push({url:url.href,body:init.body && JSON.parse(init.body),headers:init.headers});
    if (url.pathname==='/auth/v1/user') return Response.json({id,email_confirmed_at:'2026-01-01'});
    return Response.json({items:[],next_cursor:null});
  });
  const call = (suffix,headers={authorization},method='GET') => lambda({httpMethod:method,headers,rawUrl:origin+suffix,
    body:method==='GET'?undefined:JSON.stringify({first_name:'Example'})});
  assert.equal((await call('/api/affiliate-office/session',{})).statusCode,401);
  assert.equal((await call('/api/affiliate-office/session',{authorization,origin:production})).statusCode,403);
  assert.equal((await call('/api/affiliate-office/links',{authorization},'POST')).statusCode,403);
  assert.equal(calls.length,0);
  const list = await call('/.netlify/functions/advocate-office/contacts?limit=10');
  assert.equal(list.statusCode,200);
  assert.equal(list.headers['cache-control'],'no-store');
  assert.equal(JSON.parse(list.body).subject_user_id,id);
  assert.deepEqual(calls.map(c=>c.url),[project+'/auth/v1/user',project+'/rest/v1/rpc/affiliate_friday_operation']);
  assert.ok(calls.every(c=>c.headers.Authorization===authorization && c.headers.apikey===key));
  assert.deepEqual(calls[1].body,{p_action:'contacts.list',p_input:{limit:10},p_idempotency_key:null});
  const note = await call('/api/affiliate-office/contacts/'+id+'/notes');
  assert.equal(note.statusCode,200);
  assert.equal(calls.at(-1).body.p_input.contact_id,id);
  assert.equal(calls.at(-1).body.p_action,'notes.list');
  const create = await call('/api/affiliate-office/contacts',{authorization,origin,'idempotency-key':'test-send'},'POST');
  assert.equal(create.statusCode,200);
  assert.deepEqual(calls.at(-1).body,{p_action:'contacts.create',p_input:{first_name:'Example'},p_idempotency_key:'test-send'});
});

test('Netlify review only builds on the approved site and branch, with one native handler', async t => {
  const {buildReview,publishReview}=require('../scripts/staging/advocate-leads/netlify.cjs');
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'lead-netlify-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const out=path.join(base,'review');
  const env={NETLIFY:'true',COMMIT_REF:'a'.repeat(40),CONTEXT:'deploy-preview',REVIEW_ID:'396',HEAD:'codex/rva-advocate-leads-20261217',
    DEPLOY_PRIME_URL:'https://deploy-preview-396--revitalizedacademy.netlify.app',
    DEPLOY_ID:'abcdefabcdef123456789012',DEPLOY_URL:origin,SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',
    RVA_R12_PREVIEW_PUBLISHABLE_KEY:key};
  const {config, deploymentGuard}=require('../scripts/staging/config.cjs');
  for (const invalid of [{CONTEXT:'production'},{HEAD:'main'},{DEPLOY_URL:production},{SITE_ID:'unrelated'},
    {NETLIFY:''},{COMMIT_REF:''},{REVIEW_ID:'1001', DEPLOY_PRIME_URL:'https://deploy-preview-1001--revitalizedacademy.netlify.app'},
    {DEPLOY_PRIME_URL:origin},{RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_secret_bad'}]) {
    assert.throws(()=>buildReview({...env,...invalid},out));
    assert.ok(!fs.existsSync(out));
  }
  const alias=env.DEPLOY_PRIME_URL;
  for (const ref of [env.HEAD,'pull/396/head','refs/pull/396/head']) {
    const review={...env, HEAD:ref, BRANCH:ref};
    const c=config(review);
    assert.equal(c.supabaseUrl,project);
    assert.deepEqual(c.allowedOrigins,[alias]);
    assert.throws(()=>deploymentGuard({...c,projectRef:'bvooallokgfktssadsrv'},review),/isolated/);
    assert.throws(()=>require('../scripts/build-site.cjs').build(review,out),/dedicated/);
    assert.match(fs.readFileSync(path.join(__dirname,'../netlify.toml'),'utf8').split('[context."'+ref+'"]')[1].split('[')[0],
      /command = "node scripts\/staging\/advocate-leads\/netlify.cjs"/);
  }
  const cached=path.join(base,'advocate-review-dist','public');
  publishReview(env,base);
  fs.writeFileSync(path.join(cached,'stale.html'),'stale');
  const updated=publishReview({...env,COMMIT_REF:'b'.repeat(40)},base);
  assert.equal(updated.commit,'b'.repeat(40));
  assert.ok(!fs.existsSync(path.join(cached,'stale.html')));
  fs.writeFileSync(path.join(cached,'advocate-leads-build.json'),'{}');
  assert.throws(()=>publishReview(env,base),/Unexpected previous/);
  const marker=buildReview(env,out);
  const read=file=>fs.readFileSync(path.join(out,'public',file),'utf8');
  assert.equal(marker.origin,alias);
  assert.equal(marker.commit,env.COMMIT_REF);
  assert.deepEqual(JSON.parse(read('advocate-leads-build.json')),marker);
  assert.equal(read('_redirects'),'/ /portal/ 302\n/login /portal/ 302\n');
  const dom=new JSDOM(read('portal/index.html'),{url:alias+'/portal/',runScripts:'outside-only'});
  t.after(()=>dom.window.close());
  dom.window.eval(read('runtime-config.js'));
  dom.window.eval(read('js/environment.js'));
  assert.equal(dom.window.RVA_ENV.projectRef,marker.projectRef);
  assert.equal(dom.window.RVA_PUBLIC_CONFIG.advocateReassignment,true);
  assert.equal(dom.window.RVA_ENV.supabaseUrl,project);
  assert.equal(dom.window.RVA_ENV.appOrigin,alias);
  assert.equal(dom.window.RVA_ENV.edgeBaseUrl,project+'/functions/v1');
  for (const name of ['people-directory','advocate-assignment','team-calendar']) {
    const file='portal-'+name+'.js';
    assert.ok(dom.window.document.querySelector('script[src^="'+file+'"]'));
    assert.ok(read('portal/'+file).length);
  }
  dom.reconfigure({url:origin});
  assert.throws(()=>dom.window.eval(read('runtime-config.js')),/Unexpected preview origin/);
  assert.deepEqual(fs.readdirSync(path.join(out,'functions')),['advocate-office.mjs']);
  const module=await import(path.join(out,'functions','advocate-office.mjs'));
  assert.ok(module.config.path.includes('/api/affiliate-office/contacts'));
  assert.equal((await module.default(new Request(alias+'/api/affiliate-office/session'))).status,401);
  assert.equal((await module.default(new Request(origin+'/api/affiliate-office/session'))).status,403);
  assert.equal((await module.default(new Request(production+'/api/affiliate-office/session'))).status,403);
});
