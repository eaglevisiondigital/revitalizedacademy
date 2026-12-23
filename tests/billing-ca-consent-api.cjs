const {test}=require('node:test');
const assert=require('node:assert/strict');
const scope=require('../config/nmi-billing-preview.json');
const origin='https://deploy-preview-350--'+scope.host;
const url='https://'+scope.projectRef+'.supabase.co';
const context={action:'context',agreement_id:'00000000-0000-4000-9000-000000000000'};
const base={CONTEXT:'deploy-preview',SITE_ID:scope.siteId,DEPLOY_PRIME_URL:origin,
  RVA_PAYMENTS_ORIGIN:origin,RVA_PAYMENTS_PREVIEW_ORIGIN:origin,RVA_BILLING_PREVIEW_REVIEW_ID:scope.review,
  RVA_PAYMENTS_SUPABASE_URL:url,RVA_PAYMENT_GATEWAY:'nmi',RVA_PAYMENTS_MODE:'sandbox',RVA_PAYMENTS_ENABLED:'true',
  RVA_NMI_SANDBOX_MERCHANT_ID:'1376550',RVA_NMI_SANDBOX_CAD_PROCESSOR_ID:'ccprocessora',
  RVA_PAYMENTS_SUPABASE_ANON_KEY:'anon-test',RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test'};
for (const option of ['monthly','prepaid']) {
  const quote={agreement_id:context.agreement_id,option,version:'ca350-consent-v1',rendered_hash:'1'.repeat(64),
    monthly_cents:9900,amount_cents:option==='prepaid'?26700:9900,next_due_months:option==='prepaid'?3:1};
  const confirm={...quote,action:'confirm',payment_consent:true,saved_method_consent:true};
  async function call(input,options={}) {
    const {recordConsent,config}=await import('../netlify/nmi-billing-preview-functions/enrollment-consent.mts');
    const calls=[];
    const env={get:key=>({...base,...options.env})[key],async transport(path,init){
      calls.push(path);
      if(path===url+'/auth/v1/user')return Response.json({id:'verified',email:'qa@example.invalid',email_confirmed_at:'confirmed'});
      if(path===url+'/rest/v1/rpc/billing_test_consent_350'){
        const {p_action,p_data}=JSON.parse(init.body);
        assert.equal(p_action,input.action);
        assert.equal(p_data.actor_id,'verified');
        assert.equal(p_data.actor_email,'qa@example.invalid');
        assert.equal(p_data.jwt,undefined);
        return Response.json({...quote,ready:true,recorded:p_action==='confirm',rehearsal:true,private_field:'filtered',...options.result});
      }
      throw Error('Unexpected transport');
    }};
    const req=new Request(origin+config.path,{method:'POST',headers:{'content-type':'application/json',origin,
      ...(options.anonymous?{}:{authorization:'Bearer test'}),...options.headers},body:JSON.stringify(input)});
    const res=await recordConsent(req,()=>env);
    assert.match(res.headers.get('cache-control'),/no-store/);
    return {status:res.status,data:await res.json(),calls};
  }
  test(option+' consent verifies actor, binds quote, filters response and cannot invoke gateway',async()=>{
    for(const body of [context,confirm]){
      const r=await call(body);
      assert.equal(r.status,200);
      assert.deepEqual(r.data,{...quote,ready:true,rehearsal:true,recorded:body===confirm});
      assert.deepEqual(r.calls,[url+'/auth/v1/user',url+'/rest/v1/rpc/billing_test_consent_350']);
    }
    assert.equal((await call(confirm,{result:{rendered_hash:'2'.repeat(64)}})).status,409);
  });
  test(option+' rejects incomplete permissions, spoofed fields and altered terms before any transport',async()=>{
    for(const diff of [{payment_consent:false},{saved_method_consent:false},{payment_consent:'true'},
      {saved_method_consent:undefined},{amount_cents:100},{next_due_months:4},{actor_id:'forged'},{action:'charge'}]){
      const r=await call({...confirm,...diff});
      assert.equal(r.status,400);
      assert.deepEqual(r.calls,[]);
    }
    assert.equal((await call(context,{anonymous:true})).status,401);
    assert.equal((await call(context,{headers:{origin:'https://other.invalid'}})).status,403);
    assert.equal((await call(context,{env:{RVA_PAYMENTS_MODE:'live'}})).status,503);
  });
}
