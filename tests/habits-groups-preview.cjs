'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const {build, project, runtime} = require('../scripts/staging/habits-groups/build.cjs');
const origin = 'https://' + 'a'.repeat(24) + '--revitalizedacademy.netlify.app';
const local = 'http://127.0.0.1:5173';
const env = {RVA_R12_PREVIEW_PUBLISHABLE_KEY:'sb_publishable_fixture', PRIVATE_INPUT:'excluded-test-secret'};

function preview(t) {
  const base = fs.mkdtempSync(path.join(os.tmpdir(),'habit-group-preview-'));
  t.after(() => fs.rmSync(base, {recursive:true, force:true}));
  const dir = path.join(base,'dist');
  const receipt = build('draft',dir,env);
  assert.equal(receipt.project,project);
  return {dir, read: file => fs.readFileSync(path.join(dir,file),'utf8')};
}

test('The public TEST binding fails closed on other sites, real payment mode, secrets and production hosts', () => {
  function evaluate(source, site) {
    const window = {location:{origin:site}};
    vm.runInNewContext(source, {window, location:window.location});
    return window.RVA_PUBLIC_CONFIG;
  }
  const draft = runtime('draft',env);
  const config = evaluate(draft,origin);
  assert.equal(config.environment,'staging');
  assert.equal(config.supabaseUrl,'https://ferlxtisjxdvkjkgkqiy.supabase.co');
  assert.equal(config.paymentMode,'synthetic');
  assert.equal(config.appOrigin,origin);
  assert.equal(config.hhlClassGroupsPreview,true);
  assert.doesNotMatch(draft,/excluded-test-secret|voalfpxiyznnqfcqcymd/);
  assert.equal(evaluate(runtime(local,env),local).environment,'local');
  for (const other of ['https://revitalizedacademy.com','https://revitalizedacademy.netlify.app',
    origin+'.example.invalid','http://localhost:8080',origin.replace('https:','http:')]) {
    assert.throws(() => runtime(other,env));
    assert.throws(() => evaluate(draft,other));
  }
  assert.throws(() => evaluate(draft,local));
  assert.throws(() => evaluate(runtime(origin,env),origin.replace('aaa','bbb')));
  assert.throws(() => runtime('draft',{...env,CONTEXT:'production'}));
  assert.throws(() => runtime('draft',{...env,RVA_PAYMENT_MODE:'existing'}));
  for (const key of [undefined, 'sb_secret_private', require('../config/production.json').supabaseKey])
    assert.throws(() => runtime(origin,{RVA_R12_PREVIEW_PUBLISHABLE_KEY:key}));
});

test('The static build includes feature dependencies, unchanged member checks, and only TEST connections', t => {
  const {read,dir} = preview(t);
  assert.throws(() => build('draft',dir,env));
  for (const file of ['portal/index.html','portal/health-hope-live.html','member/index.html','member/app/index.html',
    'member/habits/index.html','member/events/index.html']) {
    const html = read(file);
    assert.match(html,/src="\/js\/supabase\.min\.js"/);
    assert.doesNotMatch(html,/cdn\.jsdelivr\.net/);
    for (const [,url] of html.matchAll(/<(?:script|link|img) [^>]*?(?:src|href)="([^"?]+)/g)) {
      assert(fs.existsSync(path.resolve(dir, path.posix.resolve('/',path.dirname(file),url).slice(1))), url);
    }
  }
  for (const file of ['portal/portal-programs.js','portal/health-hope-live.js','member/navigation/member-dock.css',
    'member/app/client-shell.js','member/habits/habits.js','member/events/events.js','css/review-standard.css'])
    assert.equal(read(file), fs.readFileSync(path.join(__dirname,'..',file),'utf8'));
  for (const file of ['pay','enroll.html','supabase','scripts','netlify','member/courses','tests','config'])
    assert(!fs.existsSync(path.join(dir,file)));
  assert.match(read('portal/portal-dashboard-switcher.js'), /rpc\/hhl_event_operations/);
  assert.match(read('_headers'), /connect-src 'self' https:\/\/ferlxtisjxdvkjkgkqiy\.supabase\.co;/);
  assert.doesNotMatch(read('portal/portal.js') + read('portal/portal-mfa.js'), /voalfpxiyznnqfcqcymd/);
});

test('Advocate preview only reads verified TEST data, fails on denial or subject change and blocks writes', async t => {
  const {dir} = preview(t);
  global.window = {RVA_PUBLIC_CONFIG:{appOrigin:origin,supabaseUrl:'https://' + project + '.supabase.co',
    supabaseKey:env.RVA_R12_PREVIEW_PUBLISHABLE_KEY}};
  global.location = {origin};
  t.after(()=>{delete global.window; delete global.location;});
  const {createAffiliateApiTransport} = await import(path.join(dir,'portal/affiliate-office/affiliate-api-transport.mjs'));
  let user = 'synthetic';
  let status = 200;
  let calls = 0;
  let payload = {access:'limited'};
  const api = createAffiliateApiTransport({
    getSession:async () => ({user:{id:'synthetic'}, access_token:'test-only'}),
    fetchImpl:async (url,options) => {
      calls++;
      assert.equal(options.headers.Authorization,'Bearer test-only');
      assert.equal(options.headers.apikey,env.RVA_R12_PREVIEW_PUBLISHABLE_KEY);
      assert.equal(options.redirect,'error');
      const backend = window.RVA_PUBLIC_CONFIG.supabaseUrl;
      if (url === backend+'/auth/v1/user') return Response.json({id:user,email_confirmed_at:'confirmed'});
      assert.equal(url,backend+'/rest/v1/rpc/affiliate_friday_operation');
      assert.equal(JSON.parse(options.body).p_action,'session');
      return Response.json(payload,{status});
    },
  });
  assert.deepEqual(await api.readAccess(),{access:'limited'});
  assert.equal(calls,2);
  await assert.rejects(api.createTask({title:'test'}, {idempotencyKey:'no-writing'}));
  assert.equal(calls,2);
  status = 403;
  await assert.rejects(api.readAccess(),{code:'access_denied'});
  status = 200;
  payload = {schema_version:1,subject_user_id:'different',request_id:'id',data:{access:'limited'}};
  await assert.rejects(api.readAccess(),{code:'access_denied'});
  payload = {access:'limited'};
  user = 'different';
  await assert.rejects(api.readAccess(),{code:'invalid_response'});
});

test('Netlify builds only the isolated PR with matching site, head and origins',t=>{
  const {preview,origin:alias} = require('../scripts/staging/habits-groups/preview.cjs');
  const base=fs.mkdtempSync(path.join(os.tmpdir(),'hpg-review-'));
  t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
  const output=path.join(base,'dist');
  const input={...env,NETLIFY:'true',CONTEXT:'deploy-preview',REVIEW_ID:'395',COMMIT_REF:'b'.repeat(40),
    SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',HEAD:'pull/395/head',DEPLOY_PRIME_URL:alias,DEPLOY_URL:origin};
  for (const change of [{CONTEXT:'production'},{REVIEW_ID:'394'},{SITE_ID:'another'},{HEAD:'main'},
    {DEPLOY_PRIME_URL:origin},{DEPLOY_URL:'https://revitalizedacademy.com'}])
    assert.throws(()=>preview({...input,...change},output));
  assert(!fs.existsSync(output));
  fs.mkdirSync(output);
  fs.writeFileSync(path.join(output,'old.js'),'stale');
  preview(input,output);
  assert(!fs.existsSync(path.join(output,'old.js')));
  preview(input,output);
  const script=fs.readFileSync(path.join(output,'runtime-config.js'),'utf8');
  for(const site of [alias,origin]){
    const window={location:{origin:site}};
    vm.runInNewContext(script,{window,location:window.location});
    assert.equal(window.RVA_PUBLIC_CONFIG.appOrigin,site);
    assert.equal(window.RVA_PUBLIC_CONFIG.paymentMode,'synthetic');
    assert.equal(window.RVA_PUBLIC_CONFIG.supabaseUrl,'https://'+project+'.supabase.co');
  }
  assert.throws(()=>vm.runInNewContext(script,{window:{},location:{origin:'https://revitalizedacademy.com'}}));
});
