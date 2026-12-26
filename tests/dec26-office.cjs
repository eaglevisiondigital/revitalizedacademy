'use strict';

// Isolated build and in-memory TEST replies. No external requests or accounts.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { JSDOM } = require('jsdom');
const { prepare } = require('../scripts/staging/dec26/office.cjs');
const production = require('../config/production.json');

const origin = 'https://deploy-preview-459--revitalizedacademy.netlify.app';
const project = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const settings = { environment:'staging', paymentMode:'synthetic', appOrigin:origin,
  supabaseUrl:project, supabaseKey:'sb_publishable_OfficePreviewFixtureOnly0000' };
const context = { deploy:{context:'deploy-preview'}, site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'} };
const user = { id:'11111111-1111-4111-8111-111111111111', email_confirmed_at:'2026-12-26' };
const claims = { iss:project + '/auth/v1', aud:'authenticated', role:'authenticated', sub:user.id, exp:Date.now()/1000+180 };
const access_token = 'local.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.fixture';
const root = path.join(__dirname,'..');
const read = file => fs.readFileSync(path.join(root,file));

async function fixture(t) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(),'dec26-office-'));
  t.after(()=>fs.rmSync(temp,{recursive:true,force:true}));
  const out = path.join(temp,'office');
  const asset = prepare(settings,out);
  const functions = path.join(out,'functions');
  assert.deepEqual(fs.readdirSync(functions), ['office-dashboard.mjs']);
  const wrapper = await import(pathToFileURL(path.join(functions,'office-dashboard.mjs')));
  assert.deepEqual(wrapper.config, {method:'GET',path:['session','contacts','tasks'].map(r=>'/api/affiliate-office/'+r)});
  const load = file => import(pathToFileURL(path.join(temp,'portal/affiliate-office',file)));
  for (const file of require('../config/public-files.json').filter(f=>f.startsWith('portal/affiliate-office/') && f.endsWith('.mjs'))) {
    const output = path.join(temp,file);
    fs.mkdirSync(path.dirname(output),{recursive:true});
    fs.writeFileSync(output,asset(file,read(file)));
  }
  return { asset,load,office:wrapper.default };
}

test('Office build accepts only the #459 TEST preview and leaves ordinary preview functions empty',()=>{
  for (const patch of [{environment:'production'}, {paymentMode:'existing'}, {appOrigin:origin.replace('459','458')},
    {supabaseUrl:production.supabaseUrl}, {supabaseKey:production.supabaseKey}, {supabaseKey:'not-public'}]) {
    assert.throws(()=>prepare({...settings,...patch}));
  }
  const toml = read('netlify.toml').toString();
  assert.match(toml,/\[context\.deploy-preview\.functions\]\s+directory = "scripts\/staging\/library-preview\/empty"/);
  const sections = toml.split(/(?=^\[)/m).filter(section=>section.includes('directory = "office-preview/dec26/functions"'));
  assert.deepEqual(sections.map(section=>section.split('\n')[0]),
    ['codex/rva-dec26-20261226','pull/459/head','refs/pull/459/head'].map(ref=>'[context."'+ref+'".functions]'));
});

test('The dashboard reuses TEST identity and the existing scoped Office RPC for three reads only',async t=>{
  const {asset,load,office} = await fixture(t);
  const portal = asset('portal/portal.js',read('portal/portal.js'));
  assert.doesNotMatch(portal,/advocate_owner_office_setup|ownerOfficeSetup/);
  assert.match(portal,/get_my_staff_access/);
  assert.doesNotThrow(()=>new Function(portal));
  const actions = [];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url.origin,project);
    assert.equal(options.headers.apikey,settings.supabaseKey);
    assert.equal(options.headers.Authorization,'Bearer '+access_token);
    assert.equal(options.redirect,'error');
    if (url.pathname==='/auth/v1/user') return Response.json(user);
    assert.equal(url.pathname,'/rest/v1/rpc/affiliate_friday_operation');
    const body = JSON.parse(options.body);
    assert.equal(body.p_idempotency_key,null);
    actions.push(body.p_action);
    if (body.p_action==='session') return Response.json({access:'limited',
      profile:{referral_code:'RVA-0123456789',display_name:'TEST Advocate'},
      capabilities:['personal_links','contacts','tasks']});
    return Response.json({items:[],next_cursor:null});
  });
  const getSession = async()=>({user,access_token});
  const fetchImpl = async(url,options)=>{
    assert.equal(new URL(url).origin,origin);
    const result = await office(new Request(url,options),context);
    assert.equal(result.headers.get('Cache-Control'),'no-store');
    return result;
  };
  const {window} = new JSDOM('<section id="office"></section>',{url:origin+'/portal/?workspace=affiliate',pretendToBeVisual:true});
  t.after(()=>window.close());
  const host = window.document.getElementById('office');
  const {connectLiveAffiliateOffice} = await load('live-office.mjs');
  const connection = connectLiveAffiliateOffice({doc:window.document,win:window,host,getSession,fetchImpl,personalLinksEnabled:false});
  t.after(()=>connection.dispose());
  await connection.ready;
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(host.textContent,/TEST Advocate/);
  assert.deepEqual(actions.sort(),['contacts.list','session','tasks.list']);
  const {createAffiliateApiTransport} = await load('affiliate-api-transport.mjs');
  const api = createAffiliateApiTransport({getSession,fetchImpl});
  const held = error=>error.code==='preview_read_only';
  await assert.rejects(api.createContact({first_name:'TEST'}),held);
  await assert.rejects(api.issueLink({destination_path:'/'}),held);
  await assert.rejects(api.readContact('test'),held);
  assert.equal(actions.length,3);
  api.dispose();
});

test('The wrapper rejects other hosts, contexts, routes and writes before fetching, and enforces matching Auth identity',async t=>{
  const {office} = await fixture(t);
  let calls = 0;
  t.mock.method(globalThis,'fetch',async()=>{ calls++; return Response.json({...user,id:'22222222-2222-4222-8222-222222222222'}); });
  const request = (path='session', method='GET', host=origin, caller=origin)=>new Request(host+'/api/affiliate-office/'+path,
    {method,headers:{Authorization:'Bearer '+access_token,Origin:caller}});
  for (const [input,ctx=context] of [
    [request('session','GET',origin.replace('459','458'))], [request('session','GET',origin,production.appOrigin)],
    [request(),{...context,deploy:{context:'production'}}], [request(),{...context,site:{id:'other'}}],
    [request('contacts','POST')],[request('tasks','PATCH')],[request('links','POST')],[request('contacts/other')],
  ]) assert.equal((await office(input,ctx)).status,403);
  assert.equal((await office(new Request(origin+'/api/affiliate-office/session'),context)).status,401);
  assert.equal(calls,0);
  assert.equal((await office(request(),context)).status,401);
  assert.equal(calls,1);
});
