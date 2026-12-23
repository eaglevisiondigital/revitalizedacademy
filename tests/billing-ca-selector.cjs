'use strict';
const assert=require('node:assert/strict');
const {randomBytes,randomUUID}=require('node:crypto');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {test}=require('node:test');
const {JSDOM}=require('jsdom');

const read=file=>readFileSync(join(__dirname,'../member/onboarding',file),'utf8');
const preview='https://deploy-preview-350--revitalizedacademy.netlify.app';
const token=randomBytes(32).toString('hex');
const docs=['monthly','prepaid'].map(option=>({
  client_agreement_id:randomUUID(),content_hash:randomBytes(32).toString('hex'),content_text:option,
  template_version:'CA-3M-TEST-20261222.1',signer_role:'primary_client',status:'sent',
  required_client_signatures:1,accepted_signatures:0,already_signed:false
}));
const link=doc=>'#enroll='+token+'&agreement='+doc.client_agreement_id;
const tick=()=>new Promise(resolve=>setImmediate(resolve));

async function open(t,hash,{origin=preview,agreements=docs,claim='ok',verified=true,state='onboarding',enabled=true,
  anonymous=false,contextError=false,appOrigin=preview,environment='staging',paymentMode='synthetic'}={}){
  const dom=new JSDOM(read('index.html'),{url:origin+'/member/onboarding/'+hash,runScripts:'outside-only'});
  const w=dom.window,calls=[],user={id:randomUUID(),is_anonymous:anonymous,email_confirmed_at:verified?new Date().toISOString():null};
  t.after(()=>{
    dom.window.close();
    assert.ok(calls.every(name=>['my_onboarding_context','claim_onboarding_enrollment'].includes(name)));
  });
  w.RVA_ENV={environment,paymentMode,appOrigin};
  w.RVA_PUBLIC_CONFIG=enabled?{agreementSelectorVersion:docs[0].template_version,agreementSelectorOrigin:preview}:{};
  w.supabase={createClient:()=>({
    auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){}},
    rpc:async(name,args)=>{
      calls.push(name);
      if(name==='claim_onboarding_enrollment'){
        if(args.p_token!==token||claim==='invalid')return {error:{message:'Unavailable'}};
        return {data:claim==='missing'?null:randomUUID()};
      }
      if(name==='my_onboarding_context'){
        assert.equal(args,undefined);
        if(contextError)return {error:{message:'PRIVATE CONTEXT ERROR'}};
        return {data:{access_state:state,agreements,enrollments:[]}};
      }
      throw Error('Unexpected request');
    }
  })};
  w.eval(read('onboarding.js'));
  await tick();
  assert.equal(w.location.hash,'');
  return {d:w.document,calls};
}

const direct=doc=>'?document='+doc.client_agreement_id;
for(const doc of docs)test('linked TEST document opens only '+doc.content_text+' without claiming or signing',async t=>{
  const {d,calls}=await open(t,direct(doc));
  assert.deepEqual(calls,['my_onboarding_context']);
  assert.equal(d.location.search,direct(doc));
  assert.equal(d.querySelectorAll('#agreements article').length,1);
  assert.equal(d.querySelector('#agreements details[open] .agreement-copy').textContent,doc.content_text);
  assert.equal(d.activeElement,d.querySelector('#agreements summary'));
  assert.equal(d.querySelector('#agreements input').value,'');
  assert.equal(d.querySelector('#agreements input[type=checkbox]').checked,false);
  d.getElementById('refresh').click();
  await tick();
  assert.deepEqual(calls,['my_onboarding_context','my_onboarding_context']);
  assert.equal(d.location.search,direct(doc));
  assert.equal(d.querySelectorAll('#agreements form').length,1);
});

for(const [title,url,options,read=false] of [
  ['malformed UUID','?document=invalid',{}],
  ['duplicate UUID',direct(docs[0])+'&document='+docs[0].client_agreement_id,{}],
  ['mixed query',direct(docs[0])+'&agreement='+docs[1].client_agreement_id,{}],
  ['targeted claim',direct(docs[0])+link(docs[1]),{}],
  ['untargeted claim',direct(docs[0])+'#enroll='+token,{}],
  ['secondary invitation',direct(docs[0])+'#invite='+token,{}],
  ['unverified user',direct(docs[0]),{verified:false}],
  ['anonymous user',direct(docs[0]),{anonymous:true}],
  ['other account',direct(docs[0]),{agreements:[docs[1]]},true],
  ['unknown UUID','?document='+randomUUID(),{},true],
  ['duplicate rows',direct(docs[0]),{agreements:[docs[0],docs[0]]},true],
  ['other revision',direct(docs[0]),{agreements:[{...docs[0],template_version:'other'}]},true],
  ['secondary signer',direct(docs[0]),{agreements:[{...docs[0],signer_role:'secondary_client'}]},true],
  ['suspended',direct(docs[0]),{state:'suspended'},true],
  ['context error',direct(docs[0]),{contextError:true},true],
])test('linked TEST document refuses '+title+' without disclosure',async t=>{
  const {d,calls}=await open(t,url,options);
  assert.deepEqual(calls,read?['my_onboarding_context']:[]);
  assert.equal(d.querySelector('#agreements article'),null);
  assert.equal(d.getElementById('account-email').textContent,'');
  assert.equal(d.getElementById('status').textContent,
    'This agreement is unavailable. Reopen the original enrollment invitation with the verified account.');
});

test('linked TEST document remains read-only after signature',async t=>{
  const {d,calls}=await open(t,direct(docs[0]),{agreements:[{...docs[0],already_signed:true,status:'signed'},docs[1]]});
  assert.deepEqual(calls,['my_onboarding_context']);
  assert.equal(d.querySelector('#agreements form'),null);
  assert.match(d.getElementById('agreements').textContent,/Agreement Signed/);
});

const other='https://deploy-preview-336--revitalizedacademy.netlify.app';
for(const options of [{enabled:false},{environment:'production'},{paymentMode:'existing'},{origin:other,appOrigin:other}])
  test('document filter is disabled outside opted-in synthetic #350 '+JSON.stringify(options),async t=>{
    const {d,calls}=await open(t,direct(docs[0]),options);
    assert.deepEqual(calls,['my_onboarding_context']);
    assert.equal(d.querySelectorAll('#agreements article').length,2);
  });

for(const doc of docs)test('TEST claim selects only '+doc.content_text+' and leaves consent blank',async t=>{
  const {d,calls}=await open(t,link(doc));
  assert.deepEqual(calls,['claim_onboarding_enrollment','my_onboarding_context']);
  assert.equal(d.querySelectorAll('#agreements article').length,1);
  assert.equal(d.querySelector('#agreements details[open] .agreement-copy').textContent,doc.content_text);
  assert.equal(d.activeElement,d.querySelector('#agreements summary'));
  assert.equal(d.querySelector('#agreements input').value,'');
  assert.equal(d.querySelector('#agreements input[type=checkbox]').checked,false);
  d.getElementById('refresh').click();
  await tick();
  assert.deepEqual(calls,['claim_onboarding_enrollment','my_onboarding_context','my_onboarding_context']);
  assert.equal(d.querySelectorAll('#agreements form').length,1);
});

for(const [title,fragment,options] of [
  ['missing invitation','#agreement='+docs[0].client_agreement_id,{}],
  ['malformed selector','#enroll='+token+'&agreement=invalid',{}],
  ['ambiguous selector',link(docs[0])+'&agreement='+docs[1].client_agreement_id,{}],
  ['mixed invitation',link(docs[0])+'&invite='+token,{}],
  ['unverified user',link(docs[0]),{verified:false}],
  ['rejected claim',link(docs[0]),{claim:'invalid'}],
  ['empty claim',link(docs[0]),{claim:'missing'}],
  ['unassigned document',link({client_agreement_id:randomUUID()}),{}],
  ['other revision',link(docs[0]),{agreements:[{...docs[0],template_version:'unrelated'}]}],
  ['secondary signer',link(docs[0]),{agreements:[{...docs[0],signer_role:'secondary_client'}]}],
  ['suspended account',link(docs[0]),{state:'suspended'}]
])test('TEST selector refuses '+title+' without offering a different agreement',async t=>{
  const {d,calls}=await open(t,fragment,options);
  assert.equal(d.querySelector('#agreements article'),null);
  assert.match(d.getElementById('status').textContent,/unavailable/);
  if(options.claim)assert.deepEqual(calls,['claim_onboarding_enrollment']);
  else if(!calls.includes('my_onboarding_context'))assert.deepEqual(calls,[]);
});

for(const [title,origin,fragment,enabled] of [
  ['other host','https://deploy-preview-336--revitalizedacademy.netlify.app',link(docs[1])],
  ['build without selector',preview,link(docs[1]),false],
  ['ordinary invitation',preview,'#enroll='+token],
  ['plain login',preview,'']
])test(title+' keeps the ordinary agreement list',async t=>{
  const {d,calls}=await open(t,fragment,{origin,enabled});
  assert.equal(d.querySelectorAll('#agreements article').length,2);
  assert.deepEqual(calls,fragment?['claim_onboarding_enrollment','my_onboarding_context']:['my_onboarding_context']);
});
