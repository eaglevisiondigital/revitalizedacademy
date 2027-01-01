import assert from 'node:assert/strict';
import production from '../../config/production.json' with {type:'json'};
import referral from '../../netlify/functions/affiliate-friday-referral.mjs';
import {sha256, touchCookie} from '../../netlify/functions/_shared/affiliate-referral-cookie.mjs';
import {createAffiliateVitalityHandler, vitalityRpc} from '../../supabase/functions/vitality-resume/affiliate-referral.ts';
const site = production.appOrigin;
const proxy = '/api/affiliate-referral/vitality';
const edge = production.supabaseUrl + '/functions/v1/vitality-resume';
const secret = 'isolated-vitality-referral-synthetic-test-only';
const identity = {email:'synthetic@example.invalid', first_name:'Synthetic', last_name:'Lead',
  phone:'0000000000', referral_source:'Friend / Family'};
const context = {
  site:{id:'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06'}, deploy:{context:'production'},
  params:{code:'RVA-0123456789'}
};

// Only the database and delivery providers are fakes. No network access.
function fixture(t, {enabled=true, now}={}) {
  const saved = {Netlify: globalThis.Netlify, Deno: globalThis.Deno};
  const env = {RVA_ENVIRONMENT:'production', RVA_APP_ORIGIN:site, SUPABASE_URL:production.supabaseUrl,
    RVA_AFFILIATE_ORIGIN:site, RVA_AFFILIATE_REFERRALS_ENABLED:'true',
    RVA_AFFILIATE_FORM_PROXY_SECRET:secret, RVA_HHL_SUPABASE_SERVICE_ROLE_KEY:'synthetic-key'};
  globalThis.Deno = globalThis.Netlify = {env:{get:key=>env[key]}};
  t.after(()=>Object.assign(globalThis, saved));
  const state = {commands:[], edgeRequests:[], touches:[], mail:[], leads:[], env};
  const handler = createAffiliateVitalityHandler({
    rpc:async (...params)=>{
      const cmd = vitalityRpc(enabled, ...params);
      state.commands.push(cmd);
      return cmd.args.p_action === 'start' ?
        {recipient:identity.email, mail_id:301, start_identity:identity} : {};
    },
    mail:async (...args)=>{ state.mail.push(args); return {state:'accepted'}; },
    lead:async value=>{ state.leads.push(value); return {state:'accepted'}; },
    final:async ()=>{ throw Error('Unexpected final submission'); }
  }, {enabled,secret,now});
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    if(url === production.supabaseUrl + '/rest/v1/rpc/affiliate_referral_touch') {
      state.touches.push(JSON.parse(options.body).p_data);
      return Response.json({state:'issued',expires_at:new Date(Date.now()+86400000).toISOString()});
    }
    assert.equal(url,edge);
    const request = new Request(url,options);
    state.edgeRequests.push(request.clone());
    return handler(request);
  });
  const click = async ()=>{
    const response = await referral(new Request(site+'/r/'+context.params.code+'?to=vitality-roadmap'),context);
    assert.equal(response.status,303);
    assert.equal(response.headers.get('Location'),'/consult.html');
    return response.headers.get('Set-Cookie');
  };
  const start = (body, cookie='', extra={})=>{
    const request = new Request(site+proxy,{method:'POST',body:JSON.stringify(body),
      headers:{Origin:site, 'Content-Type':'application/json',Cookie:cookie,...extra}});
    return referral(request,context);
  };
  return {state,handler,click,start};
}

export {site, proxy, edge, identity, context, production, referral, sha256, touchCookie, vitalityRpc, fixture};
