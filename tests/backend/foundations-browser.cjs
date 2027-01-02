// The real onboarding + pay scripts and the real Netlify handler run entirely
// in process. Only Auth, the PostgREST transport and the card service are fake.
const {JSDOM}=require('jsdom');
const {readFileSync}=require('node:fs');
const {setTimeout:delay}=require('node:timers/promises');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const origin='https://beta.revitalizedacademy.com';
const project='https://bvooallokgfktssadsrv.supabase.co';
const read=file=>readFileSync(file,'utf8');

async function browser({q,actor,service,code,country,currency,cents,months,expectUnavailable=false}){
  const {paymentApp}=await import('../../netlify/functions/_shared/payments.mjs');
  const payer=randomUUID(),email=payer+'@example.invalid',region=country==='CA'?'ON':'NY';
  const approved={id:payer,email,email_confirmed_at:new Date().toISOString()};
  let user,confirmed,activation,acceptance,link,outcome,failure,card,refusal;
  const pages=[];
  const close=()=>pages.forEach(page=>page.close());
  async function waitFor(condition,label){
    const end=Date.now()+4000;
    while(!condition()){
      if(failure)throw failure;
      if(Date.now()>=end)throw Error('Unreached step: '+label);
      await delay(10);
    }
  }
  const env={
    RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_SUPABASE_URL:project,
    RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',
    RVA_PAYMENTS_SANDBOX_RECIPIENTS:email,RVA_PAYMENTS_SUPABASE_ANON_KEY:'local',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'local'
  };
  const app=paymentApp({get:k=>k.startsWith('RVA_NMI_SANDBOX_')?'local':env[k]},{
    async fetcher(url,{headers,body}){
      try{
        if(url===project+'/auth/v1/user'){
          assert.equal(headers.Authorization,'Bearer synthetic');
          return Response.json(user);
        }
        assert.ok(url.startsWith(project+'/rest/v1/rpc/'));
        assert.equal(headers.Authorization,'Bearer local');
        const name=url.split('/').pop(),data=JSON.parse(body);
        if(name==='foundations_checkout'){
          link=await service('SELECT public.foundations_checkout($1,$2,$3,$4,$5)',
            [data.p_actor,data.p_activation,data.p_token_hash,data.p_mode,data.p_currencies]);
          return Response.json(link);
        }
        assert.ok(['payment_service_command','nmi_checkout_command','nmi_payment_command'].includes(name));
        if(name==='nmi_payment_command'&&data.p_action==='outcome')outcome=data.p_data;
        return Response.json(await service('SELECT public.'+name+'($1,$2)',[data.p_action,data.p_data]));
      }catch(error){failure=error;throw error;}
    },
    nmiProviderFactory:()=>({
      cardForm:()=>({gateway:'nmi'}),
      sale:async input=>{
        card=input;
        return {status:'paid',reference:input.reference,provider_mode:'sandbox',amount_cents:input.amountCents,
          currency:input.currency,provider_transaction_id:'123456',vault_id:'synthetic'};
      }
    })
  });
  const client={
    auth:{
      signUp:async args=>{
        assert.equal(args.email,email);
        assert.equal(args.options.emailRedirectTo,origin+'/member/onboarding/');
        await q('INSERT INTO auth.users(id,email) VALUES($1,$2)',[payer,email]);
        return {data:{session:null}};
      },
      getUser:async()=>({data:{user}}),
      getSession:async()=>({data:{session:user?{user,access_token:'synthetic'}:null}}),
      onAuthStateChange:fn=>{confirmed=fn;}
    },
    rpc:async(name,args={})=>{
      try{
        if(name==='my_program_packages')return {data:[]};
        if(name==='my_onboarding_context')return {data:await actor(payer,'SELECT public.my_onboarding_context()')};
        if(name==='start_my_foundations'){
          activation=await actor(payer,'SELECT public.start_my_foundations($1,$2,$3,$4,$5)',
            [args.p_plan_code,args.p_country,args.p_region,args.p_client_name,args.p_adult]);
          return {data:activation};
        }
        assert.equal(name,'sign_client_agreement_atomic');
        acceptance=await actor(payer,'SELECT public.sign_client_agreement_atomic($1,$2,$3,$4)',[
          args.p_client_agreement_id,JSON.stringify(args.p_signatures),args.p_expected_content_hash,args.p_user_agent]);
        return {data:acceptance};
      }catch(error){
        if(expectUnavailable&&name==='start_my_foundations'&&error.code==='55000')refusal=error;
        else failure=error;
        return {error};
      }
    }
  };
  function page(file,path){
    const {window:w}=new JSDOM(read(file),{url:origin+path,runScripts:'outside-only'});
    pages.push(w);
    w.RVA_PUBLIC_CONFIG=w.RVA_ENV={appOrigin:origin,supabaseUrl:project,supabaseKey:'local',environment:'staging'};
    w.supabase={createClient:()=>client};
    w.fetch=async(url,options)=>{
      const response=await app.handle(new Request(origin+url,{...options,headers:{...options.headers,Origin:origin}}));
      if(!response.ok)failure??=Error('Local '+url+' rejected: '+(await response.clone().json()).error);
      return response;
    };
    w.eval(read('js/foundations-pricing.js'));
    return w;
  }
  try{
    const intake=page('enroll.html','/enroll.html');
    intake.eval(read('js/enrollment83-bridge.js'));
    intake.eval(read('js/enrollment88-family.js'));
    const form=intake.document.getElementById('enrollment-step-one');
    form.querySelector('[name=enrollment_for][value=self]').click();
    form.querySelector('[data-plan="holistic-foundations"]').click();
    form.elements.holistic_billing_tier.value=code;
    form.elements.email.value=email;
    form.elements.age.value='30';
    // Exercise local handoff listeners without posting the guest form.
    form.dispatchEvent(new intake.Event('submit',{cancelable:true}));
    assert.equal(form.elements.selected_plan_code.value,code);
    const storage=intake.sessionStorage.getItem('ra_enrollment_context_v2');
    const next=page('enrollment-thank-you.html','/enrollment-thank-you.html');
    next.sessionStorage.setItem('ra_enrollment_context_v2',storage);
    next.eval([...next.document.scripts].find(s=>s.textContent.includes('ra_enrollment_context_v2')).textContent);
    const path=next.document.querySelector('#ra-next-actions a').getAttribute('href');
    assert.equal(path,'/member/onboarding/#payment');
    const w=page('member/onboarding/index.html',path);
    const el=id=>w.document.getElementById(id),find=s=>w.document.querySelector(s);
    w.sessionStorage.setItem('ra_enrollment_context_v2',storage);
    w.eval(read('member/onboarding/onboarding.js'));
    await waitFor(()=>el('status').textContent.includes('Sign in'),'account entry');
    el('email').value=email;el('password').value='local-fixture';
    el('foundations-create').click();
    await waitFor(()=>!el('signup-confirmation').hidden,'signup requested');
    assert.equal(el('password').value,'');
    assert.equal(el('foundations-signup'),null);
    await q('UPDATE auth.users SET email_confirmed_at=now() WHERE id=$1',[payer]);
    user=approved;
    confirmed('SIGNED_IN',{user});
    await waitFor(()=>el('foundations-signup'),'verified email');
    assert.equal(el('foundations-plan').value,code);
    el('foundations-name').value='Local Payer';
    el('foundations-country').value=country;
    el('foundations-region').value=region;
    el('foundations-adult').click();
    find('#foundations-signup button').click();
    if(expectUnavailable){
      await waitFor(()=>find('#foundations-signup [role=alert]')?.textContent.includes('Unable to start'),'signup unavailable');
      assert.equal(refusal?.message,'Foundations enrollment is not available yet.');
      assert.equal(activation,undefined);
      assert.equal(find('#agreements .agreement-copy'),null);
      assert.equal(find('a.pay-now'),null);
      assert.equal(link,undefined);
      assert.equal(card,undefined);
      return {payer,email,close};
    }
    await waitFor(()=>find('#agreements .agreement-copy'),'agreement presented');
    const copy=find('.agreement-copy').textContent;
    assert.ok(copy.includes(currency+' '+(cents/100).toFixed(2)));
    assert.ok(copy.includes('Every '+months+' month'));
    assert.equal(find('a.pay-now'),null);
    assert.equal(link,undefined);
    assert.equal(el('foundations-signup'),null);
    async function sign(){
      find('#agreements form input').value='Local Payer';
      find('#agreements form input[type=checkbox]').click();
      find('#agreements form button').click();
      await waitFor(()=>find('a.pay-now'),'signed checkout URL');
      assert.ok(el('agreements').textContent.includes('Agreement Signed'));
      assert.equal(link.activation_id,activation);
      assert.equal(link.amount_cents,cents);
      assert.equal(link.currency,currency);
      return acceptance;
    }
    async function pay(snapshotBeforeReplay){
      const path=find('a.pay-now').getAttribute('href');
      assert.match(path,/^\/pay\/[A-Za-z0-9_-]{43}$/);
      const pay=page('pay/index.html',path),get=id=>pay.document.getElementById(id);
      let submit;
      pay.RVANmiCard={mount:async(_target,_config,options)=>{submit=options.onToken;}};
      pay.eval(read('pay/payment.js'));
      await waitFor(()=>!get('payment-details').hidden&&!get('payment-begin').disabled,'quote');
      assert.equal(get('payment-begin').hidden,false);
      assert.ok(get('payment-totals').textContent.includes(currency+' '+(cents/100).toFixed(2)));
      assert.ok(get('payment-recurring-consent-text').textContent.includes(months===1?'each month':'every '+months+' months'));
      get('consent').click();get('recurring-consent').click();get('payment-begin').click();
      await waitFor(()=>submit&&!get('payment-begin').disabled,'payment consent');
      await submit('synthetic-token');
      if(failure)throw failure;
      assert.equal(card.email,email);
      assert.equal(card.amountCents,cents);
      assert.equal(card.currency,currency);
      assert.equal(card.saveCard,true);
      assert.equal(get('payment-enrollment-return').hidden,false);
      assert.equal(get('payment-enrollment-return').getAttribute('href'),'/member/onboarding/');
      const snapshot=await snapshotBeforeReplay?.();
      await service("SELECT public.nmi_payment_command('outcome',$1)",[outcome]);
      return snapshot;
    }
    return {payer,email,id:activation,sign,pay,close};
  }catch(error){close();throw error;}
}
module.exports={browser};
