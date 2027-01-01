import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {setTimeout as wait} from 'node:timers/promises';
import {test} from 'node:test';
import {JSDOM} from 'jsdom';
import {site, proxy, edge, identity, context, production, referral, sha256, touchCookie, vitalityRpc, fixture} from './helpers/vitality-referral.mjs';
import release from '../scripts/prepare-release-338.cjs';
import {affiliateVitalityEnvironment} from '../supabase/functions/vitality-resume/affiliate-preview.ts';

const file = name => readFileSync(new URL('../' + name, import.meta.url), 'utf8');

function page(t,env,fetch,cookie) {
  const dom = new JSDOM(file('consult.html'),{url:env.appOrigin+'/consult.html',runScripts:'outside-only'});
  const w = dom.window;
  t.after(()=>w.close());
  w.scrollTo=()=>{};
  w.HTMLElement.prototype.scrollIntoView=()=>{};
  w.CSS={escape:value=>String(value).replace(/[^a-zA-Z0-9_-]/g,c=>'\\'+c)};
  w.RVA_ENV={...env,edgeBaseUrl:env.supabaseUrl+'/functions/v1'};
  if (cookie) dom.cookieJar.setCookieSync(cookie, env.appOrigin);
  w.fetch=(url,options)=>fetch(url,options,dom.cookieJar.getCookieStringSync(new URL(url,env.appOrigin).href));
  for (const name of ['vitality-child.js','vitality55.js','vitality-resume.js']) w.eval(file('js/'+name));
  return w;
}

test('a fresh browser click and the actual Step 1 lead form carry the HttpOnly touch to the intake RPC',async t=>{
  const {click,state}=fixture(t);
  const cookie=await click();
  const calls=[];
  const w=page(t,production,async(url,options,requestCookies)=>{
    calls.push({url,options});
    const request=new Request(new URL(url,site),options);
    request.headers.set('Origin',site);
    request.headers.set('Cookie',requestCookies);
    return referral(request,context);
  },cookie);
  assert.equal(w.document.cookie,'');
  const [name,token]=cookie.split(';')[0].split('=');
  assert.equal(name,touchCookie);
  assert.match(cookie,/; Secure; HttpOnly; SameSite=Lax/);
  const form=w.document.querySelector('[data-vitality-lead-form]');
  for (const [key,value] of Object.entries(identity)) form.elements[key].value=value;
  form.dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));
  const panel=w.document.querySelector('[data-start-confirmation]');
  for(let i=0;i<100 && panel.hidden;i++) await wait(5);
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,proxy);
  assert.equal(calls[0].options.credentials,'same-origin');
  assert.equal(calls[0].options.redirect,'error');
  assert.equal(new Headers(calls[0].options.headers).has('apikey'),false);
  assert.doesNotMatch(calls[0].options.body,/touch_hash|affiliate_user_id/);
  assert.equal(panel.hidden,false);
  assert.equal(state.touches[0].next_hash,sha256(token));
  const command=state.commands[0];
  assert.equal(command.name,'affiliate_vitality_command');
  assert.equal(command.args.p_action,'start');
  assert.equal(command.args.p_touch_hash,state.touches[0].next_hash);
  assert.equal(command.args.p_payload.email,identity.email);
  assert.equal(command.args.p_payload.lead_owner,'edge');
  assert.ok(!JSON.stringify(command.args.p_payload).includes(token));
  assert.equal(Object.hasOwn(command.args.p_payload,'affiliate_touch_hash'),false);
  assert.equal(state.mail.length,1);
  assert.equal(state.leads.length,1);
  assert.deepEqual(state.commands.slice(1).map(c=>c.args.p_touch_hash),[null,null]);
});

test('the production release includes the checked-in referral client exactly once',()=>{
  assert.deepEqual(release.reviewedPaths().filter(name=>name==='js/vitality-resume.js'),['js/vitality-resume.js']);
});

test('production uses the proxy when enabled or unspecified and never falls back if the proxy fails',async t=>{
  const called=[];
  const w=page(t,production,async(url)=>{
    called.push(url);
    return Response.json({error:'referral_unavailable'},{status:503});
  });
  for(const flag of [true,undefined]) {
    w.RVA_PUBLIC_CONFIG={affiliateReferralsEnabled:flag};
    await assert.rejects(w.RVA_RESUME.start(identity),/referral_unavailable/);
  }
  assert.deepEqual(called,[proxy,proxy]);
});

test('an explicit opt-out and unconfigured staging preserve the direct start path',async t=>{
  for(const [env,flag] of [[production,false],[{...production,environment:'staging',supabaseUrl:'https://example.invalid',appOrigin:'https://test.invalid'},undefined]]) {
    const calls=[];
    const w=page(t,env,async(url,options)=>{
      calls.push({url,options});
      return Response.json({ok:true});
    });
    w.RVA_PUBLIC_CONFIG={affiliateReferralsEnabled:flag};
    await w.RVA_RESUME.start(identity);
    assert.equal(calls.length,1);
    assert.equal(calls[0].url,env.supabaseUrl+'/functions/v1/vitality-resume');
    assert.equal(calls[0].options.headers.apikey,env.supabaseKey);
  }
});

test('direct, unsigned, malformed cookie and untrusted browser claims never set referral ownership',async t=>{
  const {state,start,handler}=fixture(t);
  const claimed='a'.repeat(64);
  const body={action:'start',...identity,affiliate_touch_hash:claimed,p_touch_hash:claimed,
    affiliate_user_id:'user',owner_id:'owner'};
  const headers={'X-RVA-Affiliate-Touch':claimed};
  for (const cookie of ['',touchCookie+'=invalid']) assert.equal((await start(body,cookie,headers)).status,200);
  const direct=await handler(new Request(edge,{method:'POST',headers:{...headers,Origin:site},body:JSON.stringify(body)}));
  assert.equal(direct.status,200);
  const starts=state.commands.filter(command=>command.args.p_action==='start');
  assert.equal(starts.length,3);
  for(const {args} of starts){
    assert.equal(args.p_touch_hash,null);
    assert.doesNotMatch(JSON.stringify(args.p_payload),/touch_hash|affiliate_user_id|owner_id/);
  }
});

test('the signed request binds the cookie, timestamp and exact assessment-start body',async t=>{
  const {state,start,handler,click}=fixture(t);
  const cookie=(await click()).split(';')[0];
  assert.equal((await start({action:'start',...identity},cookie)).status,200);
  const captured=state.edgeRequests[0];
  const body=await captured.text();
  const tampering=[
    {'X-RVA-Affiliate-Touch':'a'.repeat(64)},
    {'X-RVA-Affiliate-Timestamp':'1000000000'},
    {'X-RVA-Affiliate-Signature':'b'.repeat(64)},
    {}
  ];
  for(const change of tampering){
    const headers=new Headers(captured.headers);
    for (const [key,value] of Object.entries(change)) headers.set(key,value);
    const modified=Object.keys(change).length ? body : body+' ';
    const response=await handler(new Request(edge,{method:'POST',headers,body:modified}));
    assert.equal(response.status,403);
  }
  assert.equal(state.mail.length,1);
  assert.equal(state.leads.length,1);
});

test('even a validly signed start cannot be used after the proxy proof expires',async t=>{
  const {state,start,click}=fixture(t,{now:()=>Date.now()+61000});
  const cookie=(await click()).split(';')[0];
  assert.equal((await start({action:'start',...identity},cookie)).status,403);
  assert.deepEqual(state.commands,[]);
});

test('the proxy accepts only start and the original draft controls all later steps',async t=>{
  const {state,start}=fixture(t);
  for(const action of ['redeem','read','recover','save','finalize','finish_final']){
    assert.equal((await start({action})).status,400);
    const {name,args}=vitalityRpc(true,action,null,null,{affiliate_touch_hash:'a'.repeat(64)});
    assert.equal(name,'affiliate_vitality_command');
    assert.equal(args.p_touch_hash,null);
    assert.deepEqual(args.p_payload,{});
  }
  assert.deepEqual(state.edgeRequests,[]);
});

test('a signed proxy touch fails visibly when Edge referrals are disabled and creates no intake',async t=>{
  const {state,start,click}=fixture(t,{enabled:false});
  const cookie=(await click()).split(';')[0];
  const response=await start({action:'start',...identity},cookie);
  assert.equal(response.status,503);
  assert.match((await response.json()).error,/could not save your referral/);
  assert.deepEqual(state.commands,[]);
  assert.deepEqual(state.mail,[]);
  assert.deepEqual(state.leads,[]);
});

test('an unaffiliated start still works when Edge referrals are disabled',async t=>{
  const {state,start}=fixture(t,{enabled:false});
  assert.equal((await start({action:'start',...identity})).status,200);
  const {name,args}=state.commands[0];
  assert.equal(name,'vitality_resume_command');
  assert.ok(!Object.hasOwn(args,'p_touch_hash'));
  assert.ok(!Object.hasOwn(args.p_payload,'affiliate_touch_hash'));
});

test('hosted affiliate preview refuses missing approval, mismatched deployments or production bindings',()=>{
  const ref='ferlxtisjxdvkjkgkqiy';
  const testEnv={RVA_ENVIRONMENT:'staging',SUPABASE_URL:'https://'+ref+'.supabase.co',
    RVA_APP_ORIGIN:'https://rva-affiliate-friday-20261124.netlify.app',RVA_PAYMENT_MODE:'synthetic',
    DENO_DEPLOYMENT_ID:ref+'_synthetic',RVA_AFFILIATE_PREVIEW_ENABLED:'true',RVA_AFFILIATE_REFERRALS_ENABLED:'true'};
  const inspect=changes=>{
    const env={...testEnv,...changes};
    return affiliateVitalityEnvironment(key=>env[key]);
  };
  assert.equal(inspect({}).preview,true);
  for(const change of [{RVA_AFFILIATE_PREVIEW_ENABLED:undefined},{RVA_AFFILIATE_REFERRALS_ENABLED:'false'},
    {DENO_DEPLOYMENT_ID:undefined},{DENO_DEPLOYMENT_ID:'other_deployment'},
    {RVA_APP_ORIGIN:site},{SUPABASE_URL:production.supabaseUrl},{RVA_APP_ORIGIN:'https://other.invalid'}]) {
    assert.throws(()=>inspect(change));
  }
});
