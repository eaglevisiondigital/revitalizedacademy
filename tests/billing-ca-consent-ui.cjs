'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID,createHash}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {JSDOM}=require('jsdom');
const read=file=>readFileSync(join(__dirname,'../member/onboarding',file),'utf8');
const origin='https://deploy-preview-350--revitalizedacademy.netlify.app';
const revision='CA-3M-TEST-20261222.1';
const flush=()=>new Promise(resolve=>setImmediate(resolve));

// JSDOM runs the real page with in-memory auth, RPC and HTTP fixtures.
// No real access token, signature, consent, payment, email or network.
async function open(t,options={}){
  const {option='monthly',practice=false,signed=!practice,host=origin}=options;
  const prepaid=option==='prepaid',id=randomUUID();
  const schedule=prepaid
    ? 'Prepaid selected. The first payment is CA$267 for three months. The next CA$99 payment is due three calendar months after the first payment.'
    : 'Monthly selected. The first payment is CA$99. The next CA$99 payment is due one calendar month after the first payment.';
  const text='Selected option and payment schedule\n'+schedule;
  const doc={client_agreement_id:id,name:'Offline enrollment',template_version:revision,signer_role:'primary_client',
    status:signed?'signed':'sent',already_signed:signed,required_client_signatures:1,accepted_signatures:signed?1:0,
    content_hash:createHash('sha256').update(text).digest('hex'),content_text:text,...options.document};
  const quote={ready:true,recorded:false,rehearsal:practice,agreement_id:id,rendered_hash:doc.content_hash,
    version:'ca350-consent-v1',option,amount_cents:prepaid?26700:9900,monthly_cents:9900,next_due_months:prepaid?3:1};
  const user={id:randomUUID(),email:practice?'practice@example.invalid':'member@example.test',
    email_confirmed_at:'2026-12-23T00:00:00Z',is_anonymous:false,...options.user};
  const url=host+'/member/onboarding/'+(options.query??'?document='+id);
  const dom=new JSDOM(read('index.html'),{url,runScripts:'outside-only'});
  const w=dom.window,d=w.document,calls=[],rpcs=[];
  let authChange;
  const auth={getUser:async()=>({data:{user}}),onAuthStateChange(fn){authChange=fn;},
    getSession:async()=>({data:{session:options.session===undefined?{user,access_token:'offline-only'}:options.session}})};
  w.RVA_ENV={environment:'staging',paymentMode:'synthetic',appOrigin:host,...options.env};
  w.RVA_PUBLIC_CONFIG={managedBillingOnly:true,agreementSelectorVersion:revision,agreementSelectorOrigin:host,...options.config};
  w.supabase={createClient:()=>({auth,rpc:async name=>{
    rpcs.push(name);
    return {data:{access_state:'onboarding',agreements:[doc],enrollments:[]}};
  }})};
  w.fetch=async(path,init)=>{
    const body=JSON.parse(init.body);
    calls.push({path,body,init});
    const data=body.action==='context'?{...quote,...options.context}:{...quote,recorded:true,...options.confirm};
    if(options.delay===body.action)await options.pending;
    if(options.fail===body.action)throw Error('Private fixture failure');
    return {ok:true,redirected:false,json:async()=>data};
  };
  t.after(()=>{
    for(const call of calls){
      assert.equal(call.path,'/api/payments/enrollment-consent');
      assert.equal(call.init.mode,'same-origin');
      assert.equal(call.init.credentials,'omit');
      assert.equal(call.init.redirect,'error');
      assert.equal(call.init.method,'POST');
      assert.equal(call.init.headers.Authorization,'Bearer offline-only');
    }
    assert.ok(rpcs.every(name=>name==='my_onboarding_context'));
    dom.window.close();
  });
  w.eval(read('onboarding.js'));
  await flush();
  return {d,calls,quote,auth,logout:()=>authChange('SIGNED_OUT',null),el:id=>d.getElementById(id)};
}

for(const option of ['monthly','prepaid'])for(const practice of [true,false]){
  test(option+' '+(practice?'practice':'signed')+' requires two independent choices and one explicit confirmation',async t=>{
    const {d,calls,quote,el}=await open(t,{option,practice});
    const section=el('enrollment-consent'),button=el('confirm-consent');
    assert.equal(section.dataset.rehearsal,String(practice));
    assert.equal(section.dataset.option,option);
    assert.equal(section.dataset.recorded,'false');
    assert.equal(section.closest('form'),null);
    assert.equal(section.previousElementSibling.tagName,practice?'FORM':'DETAILS');
    assert.equal(d.querySelectorAll('#agreements form').length,practice?1:0);
    assert.match(el('consent-terms').textContent,/three months.*CA\$99 Good Faith deposit/);
    assert.ok(el('consent-terms').textContent.includes(option==='prepaid'?'CA$267 for three months':'CA$99 for the first month'));
    assert.ok(el('saved-method-consent').parentElement.textContent.includes(option==='prepaid'?'three calendar months':'one calendar month'));
    if(practice)assert.match(section.textContent,/TEST practice.*no payment authority.*no agreement.*no charge/);
    const a=el('payment-consent'),b=el('saved-method-consent');
    assert.ok(!a.checked&&!b.checked&&button.disabled);
    a.click();button.click();assert.ok(button.disabled);
    a.click();b.click();button.click();assert.ok(button.disabled);
    a.click();assert.ok(!button.disabled);
    assert.deepEqual(calls.map(c=>c.body),[{action:'context',agreement_id:quote.agreement_id}]);
    button.click();button.click();
    await flush();
    const {ready,recorded,rehearsal,...terms}=quote;
    assert.deepEqual(calls.slice(1).map(c=>c.body),[{action:'confirm',...terms,payment_consent:true,saved_method_consent:true}]);
    assert.equal(section.dataset.recorded,'true');
    assert.equal(el('confirm-consent'),null);
    assert.match(el('consent-status').textContent,/Both .* recorded.*no charge/i);
    if(practice){
      assert.equal(d.querySelector('#agreements form input[type=checkbox]').checked,false);
      assert.equal(d.querySelector('#agreements form input').value,'');
    }
  });
}

test('private, unsigned, mismatched or unavailable contexts never expose payment controls',async t=>{
  for(const options of [
    {signed:false},{document:{already_signed:false}},{document:{status:'waived'}},{document:{accepted_signatures:0}},
    {document:{signer_role:'secondary_client'}},{document:{template_version:'another'}},{user:{is_anonymous:true}},
    {session:null},{session:{user:{id:randomUUID()},access_token:'wrong-user'}},{query:''},
    {host:origin.replace('350','336')},{env:{environment:'production'}},{config:{managedBillingOnly:false}}
  ]){
    const {el,calls}=await open(t,options);
    assert.equal(el('enrollment-consent'),null);
    assert.equal(calls.length,0);
  }
  for(const bad of [{ready:false},{recorded:null},{rehearsal:true},{version:'other'},{amount_cents:9800},
    {next_due_months:3},{monthly_cents:8900},{rendered_hash:'unknown'},{agreement_id:randomUUID()},
    {option:'prepaid',amount_cents:26700,next_due_months:3}]){
    const {el,calls}=await open(t,{context:bad});
    assert.equal(el('enrollment-consent'),null);
    assert.equal(calls.length,1);
    assert.ok(el('agreements').querySelector('details'));
  }
});

test('an unavailable API leaves the practice signature form unchanged',async t=>{
  const {el}=await open(t,{practice:true,fail:'context'});
  assert.equal(el('enrollment-consent'),null);
  assert.equal(el('agreements').querySelector('form button').textContent,'Sign Agreement');
  assert.doesNotMatch(el('account-panel').textContent,/Private fixture/);
});
test('recorded permissions load read-only without issuing another confirmation',async t=>{
  const {el,calls}=await open(t,{context:{recorded:true}});
  assert.equal(el('enrollment-consent').dataset.recorded,'true');
  assert.equal(el('confirm-consent'),null);
  assert.equal(calls.length,1);
});
test('uncertain or changed confirmation requires refresh and never reports success or retries',async t=>{
  for(const options of [{confirm:{recorded:false}},{confirm:{amount_cents:26700}},{fail:'confirm'}]){
    const {el,calls}=await open(t,options);
    el('payment-consent').click();el('saved-method-consent').click();el('confirm-consent').click();
    await flush();
    assert.equal(el('enrollment-consent').dataset.recorded,'false');
    assert.match(el('consent-status').textContent,/Refresh Status/);
    assert.equal(el('confirm-consent'),null);
    assert.equal(calls.length,2);
  }
});
test('session change before submitting blocks a stale form',async t=>{
  const {el,auth,calls}=await open(t);
  auth.getSession=async()=>({data:{session:{user:{id:randomUUID()},access_token:'different-user'}}});
  el('payment-consent').click();el('saved-method-consent').click();el('confirm-consent').click();
  await flush();
  assert.equal(calls.length,1);
  assert.equal(el('confirm-consent'),null);
});
test('signing out while context or confirmation is pending discards the late response',async t=>{
  for(const delay of ['context','confirm']){
    const {promise,resolve}=Promise.withResolvers();
    const {el,logout,calls}=await open(t,{delay,pending:promise});
    if(delay==='confirm'){
      el('payment-consent').click();el('saved-method-consent').click();el('confirm-consent').click();
      await flush();
    }
    assert.equal(calls.at(-1).body.action,delay);
    logout();resolve();await flush();
    assert.equal(el('enrollment-consent'),null);
    assert.equal(el('agreements').textContent,'');
  }
});
