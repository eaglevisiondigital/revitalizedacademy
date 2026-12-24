import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {giftPage} from '../netlify/functions/_shared/gift-page.mjs';
import {giftWorkflow} from '../netlify/functions/_shared/gift-workflow.mjs';
import {giftQuery} from '../netlify/functions/_shared/gift-query.mjs';

const context={site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'},deploy:{context:'production',published:true,id:'a'.repeat(24)}};
const origin='https://revitalizedacademy.com';
const fixture={CONTEXT:'production',SITE_ID:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06',RVA_PAYMENTS_ORIGIN:origin,
  RVA_PAYMENTS_SUPABASE_URL:'https://voalfpxiyznnqfcqcymd.supabase.co',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'fixture-service',
  RVA_PAYMENTS_SUPABASE_ANON_KEY:'fixture-public',RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'live',
  RVA_PAYMENTS_ENABLED:'true',RVA_NMI_LIVE_MERCHANT_ID:'1373228',RVA_NMI_LIVE_CAD_PROCESSOR_ID:'8520429',
  RVA_NMI_LIVE_WEBHOOK_SIGNING_KEY:'fixture-signing',RVA_NMI_LIVE_API_KEY:'fixture-api',
  RVA_NMI_LIVE_TOKENIZATION_KEY:'fixture-token',RESEND_API_KEY:'fixture-email',REVITALIZED_EMAIL_FROM:'billing@example.invalid',
  RVA_GIFT_RELEASE:'gift-cad-v1',RVA_GIFT_REVERSALS:'original-full-v1',RVA_GIFT_CODE_KEY:'b'.repeat(64)};
const env=overrides=>({get:name=>({...fixture,...overrides})[name]});
test('member page requires a pinned live release and the restricted SQL readiness check',async()=>{
  let calls=0;
  const fetcher=async (url,options)=>{
    calls++;
    assert.equal(url,fixture.RVA_PAYMENTS_SUPABASE_URL+'/rest/v1/rpc/rva_gift_service');
    assert.equal(JSON.parse(options.body).p_action,'ready');
    return Response.json({redeem:true,purchase:true});
  };
  const get=changes=>giftWorkflow(env(changes),{fetcher,context})(new Request(origin+'/api/gifts/'));
  for (const invalid of [{DEPLOY_ID:'b'.repeat(24)},{RVA_GIFT_RELEASE:''},{CONTEXT:'deploy-preview'},
    {RVA_GIFT_CODE_KEY:'bad'},{RESEND_API_KEY:''},{RVA_PAYMENTS_MODE:'sandbox'}]) {
    assert.equal((await get(invalid)).status,503);
  }
  assert.equal(calls,0);
  const valid=await get({});
  assert.equal(valid.status,200);
  assert.match(valid.headers.get('cache-control'),/no-store/);
  assert.match(valid.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  const text=await valid.text();
  assert.doesNotMatch(text,/fixture-(?:service|public|signing)|8520429|1373228/);
  assert.match(text,/Send a gift card/);
  assert.match(text,/Use a gift card/);
  assert.equal(calls,1);
});
test('cross-origin, unexpected payload and missing session cannot reach a payment claim',async()=>{
  const calls=[];
  const handle=giftWorkflow(env(),{context,fetcher:async url=>{calls.push(url);return Response.json({});}});
  for (const headers of [{Origin:origin},{Origin:'https://bad.example',Authorization:'Bearer fake-fake-fake-fake-fake'}]) {
    assert.ok((await handle(new Request(origin+'/api/gifts/buy',{method:'POST',headers}))).status>=400);
  }
  assert.deepEqual(calls,[]);
});
async function browser(t) {
  const page=await giftPage({},true).text();
  const {window:w}=new JSDOM(page,{url:origin+'/api/gifts/',runScripts:'outside-only'});
  t.after(()=>w.close());
  const calls=[];
  w.RVA_PUBLIC_CONFIG={};
  w.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'fixture-member',user:{id:'local-member'}}}})}})};
  w.fetch=async (url,options)=>{
    assert.equal(options.headers.Authorization,'Bearer fixture-member');
    calls.push({url,data:JSON.parse(options.body)});
    if (url.endsWith('/invoices')) return Response.json({invoices:[{id:'invoice-first',sent:'2026-12-22',cents:1010}]});
    if (url.endsWith('/redeem')) return Response.json({applied_cents:1010,balance_cents:25});
    if (url.endsWith('/form')) return Response.json({gateway:'nmi'});
    if (url.endsWith('/buy')) return Response.json({status:'awaiting_verification'});
    assert.fail('unexpected route');
  };
  w.RVANmiCard={mount:async (target,config,{onToken})=>{
    assert.equal(config.gateway,'nmi');
    await Promise.all([onToken('one-use-token'),onToken('second-use-token')]);
  }};
  w.eval(w.document.querySelector('script[nonce]').textContent);
  await new Promise(resolve=>setImmediate(resolve));
  const get=id=>w.document.getElementById(id);
  assert.equal(get('options').hidden,false);
  return {w,calls,get};
}
test('browser requires consent, submits one token once, never displays payment data or code in URLs',async t=>{
  const {get,calls,w}=await browser(t);
  get('amount').value='10.01';
  get('recipient').value='recipient@example.invalid';
  const buy=()=>get('buy').onsubmit({preventDefault(){}});
  await buy();
  assert.equal(calls.length,1);
  get('pay-consent').checked=true;
  await buy();
  assert.equal(calls.filter(c=>c.url.endsWith('/buy')).length,1);
  assert.equal(calls.at(-1).data.cents,1001);
  assert.equal(calls.at(-1).data.token,'one-use-token');
  assert.match(get('payment-status').textContent,/verifying your payment/);
  assert.equal(w.location.href,origin+'/api/gifts/');
});
test('browser uses the selected member invoice and clears the code before posting',async t=>{
  const {get,calls}=await browser(t);
  get('invoice').selectedIndex=1;
  get('code').value='rva-abcd-efgh-jklm-npqr';
  get('apply-consent').checked=true;
  await get('redeem').onsubmit({preventDefault(){}});
  assert.equal(get('code').value,'');
  assert.equal(calls.at(-1).data.invoice,'invoice-first');
  assert.equal(calls.at(-1).data.code,'RVA-ABCD-EFGH-JKLM-NPQR');
  assert.match(get('payment-status').textContent,/CA\$10\.10.*CA\$0\.25/);
});
test('completed sales require successful separate settlement of the same amount and strict XML fields',async()=>{
  const query=async alteration=>giftQuery(env(),async(url,o)=>{
    const type=o.body.get('report_type');
    const info=type==='test_mode_status'?'<test_mode_enabled>false</test_mode_enabled>':
      type==='profile'?'<account_details><test_mode_enabled>false</test_mode_enabled><account_status>Active</account_status><merchant_id>1373228</merchant_id></account_details><processors><processor id="8520429" alias="elavonemv"><status>Active</status><currencies>CAD</currencies></processor></processors>':
      alteration('<transaction><condition>complete</condition><transaction_id>501</transaction_id><order_id>gift-order</order_id><currency>CAD</currency><processor_id>8520429</processor_id><action><action_type>sale</action_type><amount>10.00</amount><success>1</success></action><action><action_type>settle</action_type><amount>10.00</amount><success>1</success></action></transaction>');
    return new Response('<nm_response>'+info+'</nm_response>');
  },'501');
  assert.equal((await query(x=>x)).settled,true);
  for (const invalid of [x=>x.replace('settle','sale'),x=>x.replace('10.00','10.01'),
    x=>x.replace('<currency>','<currency>CAD</currency><currency>'),x=>x.replace('<condition>','<test_mode>1</test_mode><condition>'),
    x=>x.replace('</transaction>','<error>bad</error></transaction>'),x=>x+x]) {
    await assert.rejects(()=>query(invalid));
  }
});
test('published invocation works without optional build variables, mismatched site or unpublished deploy fails closed',async()=>{
  const runtime=env({SITE_ID:undefined,CONTEXT:undefined,DEPLOY_ID:undefined});
  const request=new Request(origin+'/api/gifts/');
  const get=ctx=>giftWorkflow(runtime,{context:ctx,fetcher:async()=>Response.json({redeem:true,purchase:true})})(request);
  assert.equal((await get(context)).status,200);
  for (const ctx of [null,{...context,site:{id:'different'}},
    {...context,deploy:{...context.deploy,published:false}},
    {...context,deploy:{...context.deploy,context:'deploy-preview'}}]) {
    assert.equal((await get(ctx)).status,503);
  }
});

test('purchases remain hidden while the reversal control is held, redemption remains available',async t=>{
  for(const [flag,ready,disabled] of [[undefined,true,true],['original-full-v1',false,true],['original-full-v1',true,false]]) {
    const page=giftWorkflow(env({RVA_GIFT_REVERSALS:flag}),{context,
      fetcher:async()=>Response.json({redeem:true,purchase:ready})});
    const res=await page(new Request(origin+'/api/gifts/'));
    assert.equal(res.status,200);
    const dom=new JSDOM(await res.text());
    t.after(()=>dom.window.close());
    const doc=dom.window.document;
    assert.equal(doc.querySelector('#purchase').disabled,disabled);
    assert.equal(doc.querySelector('#buy').parentElement.hidden,disabled);
    assert.equal(doc.querySelector('#use').hidden,false);
    assert.doesNotMatch(doc.body.textContent,/8520429|1373228|elavonemv/);
  }
});

test('all entry points reject preview context without calling any transport',async()=>{
  let calls=0;
  const handle=giftWorkflow(env(),{context:{...context,deploy:{...context.deploy,context:'deploy-preview',published:false}},
    fetcher:async()=>{calls++;throw Error('Unexpected transport');}});
  for(const name of ['','form','buy','invoices','redeem','staff-order','staff-reverse']){
    const res=await handle(new Request(origin+'/api/gifts/'+name,{method:name?'POST':'GET'}));
    assert.equal(res.status,503);
    assert.deepEqual(await res.json(),{error:'gift_unavailable'});
  }
  assert.equal(calls,0);
});

test('funding requires the account, numeric processor and route together with active CAD support',async()=>{
  const {giftAccount}=await import('../netlify/functions/_shared/gift-query.mjs');
  const row=(attributes,body='')=>'<processor '+attributes+'>'+body+
    '<status>Active</status><currencies>CAD</currencies></processor>';
  const verified=row('id="8520429" alias="elavonemv"');
  const check=async (rows,account='1373228')=>giftAccount(env(),async(url,o)=>{
    const info=o.body.get('report_type')==='test_mode_status'?'<test_mode_enabled>0</test_mode_enabled>':
      '<account_details><test_mode_enabled>0</test_mode_enabled><account_status>Active</account_status>'+
      (account?'<merchant_id>'+account+'</merchant_id>':'')+'</account_details><processors>'+rows+'</processors>';
    return new Response('<nm_response>'+info+'</nm_response>');
  });
  for(const valid of [verified,row('id="elavonemv"','<processor_instance_id>8520429</processor_instance_id>'),
      row('id="elavonemv"','<processor_id>8520429</processor_id>')]) {
    assert.equal((await check(valid)).processor,'8520429');
  }
  for(const invalid of [row('id="elavonemv"'),row('id="8520429"'),verified+verified,
    row('id="8520429"')+row('id="elavonemv"'),row('id="8520429" alias="wrong"'),
    row('id="elavonemv" processor_id="8520429" processor_instance_id="8520429"'),
    verified.replace('CAD','USD'),verified.replace('Active','Inactive')]){
    await assert.rejects(check(invalid),{status:503});
  }
  for(const invalid of ['','1111111']) await assert.rejects(check(verified,invalid),{status:503});
});

test('a misconfigured merchant stops a purchase before any upstream access',async()=>{
  let calls=0;
  const handle=giftWorkflow(env({RVA_NMI_LIVE_MERCHANT_ID:'1111111'}),{context,
    fetcher:async()=>{calls++;throw Error('Unexpected transport');}});
  const res=await handle(new Request(origin+'/api/gifts/buy',{method:'POST',headers:{Origin:origin}}));
  assert.equal(res.status,503);
  assert.equal(calls,0);
});
