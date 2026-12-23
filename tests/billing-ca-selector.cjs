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

async function open(t,hash,{origin=preview,agreements=docs,claim='ok',verified=true,state='onboarding',enabled=true}={}){
  const dom=new JSDOM(read('index.html'),{url:origin+'/member/onboarding/'+hash,runScripts:'outside-only'});
  const w=dom.window,calls=[],user={id:randomUUID(),email_confirmed_at:verified?new Date().toISOString():null};
  t.after(()=>{
    dom.window.close();
    assert.ok(calls.every(name=>['my_onboarding_context','claim_onboarding_enrollment'].includes(name)));
  });
  w.RVA_ENV={environment:'staging',paymentMode:'synthetic',appOrigin:preview};
  w.RVA_PUBLIC_CONFIG=enabled?{agreementSelectorVersion:docs[0].template_version}:{};
  w.supabase={createClient:()=>({
    auth:{getUser:async()=>({data:{user}}),onAuthStateChange(){}},
    rpc:async(name,args)=>{
      calls.push(name);
      if(name==='claim_onboarding_enrollment'){
        if(args.p_token!==token||claim==='invalid')return {error:{message:'Unavailable'}};
        return {data:claim==='missing'?null:randomUUID()};
      }
      if(name==='my_onboarding_context')return {data:{access_state:state,agreements,enrollments:[]}};
      throw Error('Unexpected request');
    }
  })};
  w.eval(read('onboarding.js'));
  await tick();
  assert.equal(w.location.hash,'');
  return {d:w.document,calls};
}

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
