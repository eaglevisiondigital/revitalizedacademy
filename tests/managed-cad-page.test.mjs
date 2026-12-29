import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {JSDOM} from 'jsdom';
import {managedCadPage} from '../netlify/functions/_shared/managed-cad-page.mjs';

const origin='https://revitalizedacademy.com', base=origin+'/membership-payments/';
const page=managedCadPage(new Request(base));
const html=await page.text();
const clientResponse=managedCadPage(new Request(base+'portal.js'));
const script=await clientResponse.text();
const flush=()=>new Promise(done=>setImmediate(done));

function setup(t,options={}){
  const schedule={schedule_id:randomUUID(),plan_code:'holistic_foundations_monthly_99',currency:'CAD',
    amount_cents:9900,months:1,state:'pending',projected_renewal:'2027-01-22T00:00:00Z',can_start:true,
    card:{gateway:'nmi',mode:'live',tokenizationKey:'local-public-fixture'},...options.schedule};
  const {window:w}=new JSDOM(html,{url:base+(options.hash??'#'+schedule.schedule_id),runScripts:'outside-only'});
  t.after(()=>w.close());
  const id=name=>w.document.getElementById(name);
  const session={user:{id:randomUUID()},access_token:'fixture'};
  const calls=[],mounted=[];
  let current=session;
  w.RVA_PUBLIC_CONFIG={};
  w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:current}})}})};
  w.RVANmiCard={mount:async(_,__,controls)=>{mounted.push(controls);return ()=>{};}};
  w.confirm=()=>true;
  w.fetch=async(url,opts)=>{
    if(!url.startsWith('/api/payments/managed/'))throw Error();
    const op=url.split('/').at(-1);
    calls.push({op,body:JSON.parse(opts.body),auth:opts.headers.Authorization});
    if(options.denied)return Response.json({error:'verified_sign_in_required'},{status:403});
    if(op==='start')Object.assign(schedule,{state:'active',due_at:schedule.projected_renewal});
    if(op==='cancel')schedule.state='cancelled';
    return Response.json(schedule);
  };
  w.eval(script);
  return {w,id,calls,mounted,schedule,signOut:()=>{current=null;},
    submit:name=>id(name).dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}))};
}

test('a static, no-store, same-origin page carries no identity or session data',()=>{
  assert.equal(page.status,200);
  assert.match(page.headers.get('cache-control'),/no-store/);
  assert.match(page.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.doesNotMatch(html,/tokenizationKey|access_token|RVA_NMI_|@example/);
  assert.doesNotMatch(script,/console\.|\.innerHTML|localStorage|sessionStorage/);
  for(const url of ['https://other.invalid/membership-payments/',base+'?id=example',base+'other']){
    assert.equal(managedCadPage(new Request(url)).status,404);
  }
});
for(const [suffix,amount_cents,months] of [['monthly_99',9900,1],['3_month',26700,3],['6_month',47400,6],['annual',82800,12]]){
  test('payer review, independent approvals, one protected charge and cancellation '+amount_cents,async t=>{
    const f=setup(t,{schedule:{plan_code:'holistic_foundations_'+suffix,amount_cents,months}});
    const {id,submit,mounted,calls,w}=f;
    await flush();
    assert.equal(id('approvals').hidden,false);
    assert.equal(id('payment').checked,false);
    assert.equal(id('saved').checked,false);
    assert.ok(id('charge').textContent.startsWith('CA$'+amount_cents/100));
    assert.match(id('terms').textContent,months===1?/CA\$297/:new RegExp(months+' months in advance'));
    assert.match(id('due').textContent,/January 22, 2027/);
    id('payment').click();
    submit('approvals');
    await flush();
    assert.equal(mounted.length,0);
    id('saved').click();
    submit('approvals');
    await flush();
    assert.equal(mounted.length,1);
    id('saved').click();
    await mounted[0].onToken('revoked-approval');
    assert.deepEqual(calls.map(c=>c.op),['summary']);
    id('saved').click();
    submit('approvals');
    await flush();
    await mounted[1].onToken('transient-fixture');
    await mounted[1].onToken('duplicate');
    assert.deepEqual(calls.map(c=>c.op),['summary','start','summary']);
    assert.deepEqual(calls[1].body,{schedule_id:f.schedule.schedule_id,payment_token:'transient-fixture',
      plan_code:f.schedule.plan_code,amount_cents,months,consent:true,saved_method_consent:true});
    assert.equal(id('approvals').hidden,true);
    assert.match(id('due').textContent,/Payment due on January 22, 2027/);
    assert.doesNotMatch(w.document.body.textContent,/transient-fixture|local-public-fixture/);
    id('cancel').click();
    await flush();
    assert.equal(calls.at(-1).op,'cancel');
    assert.ok(calls.every(c=>c.auth==='Bearer fixture'));
    assert.equal(id('cancel').hidden,true);
  });
}
test('direct discovery, session loss, expired permission and refused account',async t=>{
  const f=setup(t,{hash:'',schedule:{can_start:false}});
  const blocked=setup(t,{denied:true});
  const drift=setup(t,{schedule:{amount_cents:8900}});
  await flush();
  assert.deepEqual(f.calls[0].body,{});
  assert.equal(f.id('approvals').hidden,true);
  assert.equal(blocked.id('login').hidden,false);
  assert.equal(blocked.id('review').hidden,true);
  assert.equal(drift.id('review').hidden,true);
  f.signOut();
  f.id('cancel').click();
  await flush();
  assert.equal(f.calls.length,1);
  assert.equal(f.id('review').hidden,true);
});
test('staff assign requests only the signed agreement and membership, never sends or charges',async t=>{
  const f=setup(t,{hash:'#assign'});
  await flush();
  assert.equal(f.id('staff').hidden,false);
  const membership_id=randomUUID(),agreement_id=randomUUID();
  f.id('member').value=membership_id;
  f.id('agreement').value=agreement_id;
  f.submit('staff');
  await flush();
  assert.deepEqual(f.calls,[{op:'assign',body:{membership_id,agreement_id},auth:'Bearer fixture'}]);
  assert.equal(f.id('review-link').href,base+'#'+f.schedule.schedule_id);
  assert.equal(f.id('approvals').hidden,true);
});

test('managed payment routes avoid checkout rewrites and isolate hosted card scripts and frames',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const handler=read('netlify/functions/managed-cad-page.mts');
  const redirects=[...read('netlify.toml').matchAll(/^\s*from\s*=\s*["']([^"']+)["']/gm)].map(m=>m[1]);
  const paths=['/membership-payments/','/membership-payments/portal.js'];
  assert.deepEqual([...handler.matchAll(/['"](\/[^'"]+)['"]/g)].map(m=>m[1]),paths);
  assert.ok(html.includes('src="'+paths[1]+'"'));
  assert.ok(!html.includes('/pay/managed'));
  for(const [index,route] of paths.entries()){
    for(const pattern of redirects){
      const match=pattern.endsWith('*')?route.startsWith(pattern.slice(0,-1)):route===pattern;
      assert.equal(match,false,route+' intercepted by '+pattern);
    }
    const res=index===0?page:clientResponse;
    assert.equal(res.status,200);
    assert.equal(res.headers.get('cache-control'),'private, no-store');
    assert.equal(res.headers.get('referrer-policy'),'no-referrer');
    assert.equal(res.headers.get('x-frame-options'),'DENY');
    assert.match(res.headers.get('content-type'),index===0?/^text\/html/:/^text\/javascript/);
    const csp=res.headers.get('content-security-policy').split('; ');
    assert.ok(csp.includes("script-src 'self' https://cdn.jsdelivr.net https://secure.nmi.com"));
    assert.ok(csp.includes('frame-src https://secure.nmi.com'));
    assert.ok(csp.includes("frame-ancestors 'none'"));
    assert.ok(csp.includes("form-action 'none'"));
    assert.equal(managedCadPage(new Request(origin+route.replace('/membership-payments/','/pay/managed/'))).status,404);
  }
});
