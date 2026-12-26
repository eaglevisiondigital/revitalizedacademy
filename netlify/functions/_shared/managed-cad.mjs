import {renewalEnabled,validateRenewal} from './managed-renewals.mjs';
import {SaxesParser} from 'saxes';
import {decimal, PaymentError} from './payment-domain.mjs';
import {paymentEnvironment, paymentMode, paymentRpc} from './payment-rpc.mjs';
import {gateway, requireEnrollmentNmi} from './payment-gateway.mjs';
import {validNmiToken} from './nmi.mjs';
import {recordNmiOutcome} from './nmi-outcomes.mjs';

const prices = new Map([
  ['holistic_foundations_monthly_99', [9900,1]],
  ['holistic_foundations_3_month', [26700,3]],
  ['holistic_foundations_6_month', [47400,6]],
  ['holistic_foundations_annual', [82800,12]],
]);
const origin = 'https://revitalizedacademy.com';
const uuid = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);
const reject = (code='payment_processing',status=409) => { throw new PaymentError(code,status); };
const uncertain = () => reject('provider_response_uncertain',503);

// Only direct fields under a single transaction count. A neighboring action,
// duplicate field, ambiguous order or a test-mode response cannot verify a sale.
export function verifyManagedQuery(xml, claim, transaction, processor) {
  if (typeof xml !== 'string' || xml.length>256000) uncertain();
  const parser = new SaxesParser(), path = [], tx = new Map(), envelope = new Map(), actions = [];
  let capture, text, seen = false;
  parser.on('doctype',uncertain);
  parser.on('opentag',({name})=>{
    if (capture || /^error/i.test(name) || path.length>24) uncertain();
    path.push(name);
    if (path.length===1 && name!=='nm_response') uncertain();
    if (name==='transaction') {
      if (seen || path.length!==2) uncertain();
      seen=true;
    }
    if(path.length===2 && ['merchant_id','test_mode','test_mode_enabled'].includes(name)) {
      if(envelope.has(name)) uncertain();
      capture=envelope;
      text='';
      return;
    }
    if(path[1]!=='transaction') return;
    if (name==='action') {
      if(path.length!==3) uncertain();
      actions.push(new Map());
    }
    if (path.length===3 && ['transaction_id','order_id','processor_id','condition','currency',
      'merchant_id','test_mode','test_mode_enabled','initial_transaction_id'].includes(name)) capture=tx;
    if(path.length===4 && path[2]==='action' && ['action_type','success','response_code','amount'].includes(name)) {
      capture=actions.at(-1);
    }
    if(capture?.has(name)) uncertain();
    text='';
  });
  const collect=value=>{ if(capture) text+=value; };
  parser.on('text',collect);
  parser.on('cdata',collect);
  parser.on('closetag',({name})=>{capture?.set(name,text.trim()); capture=null; path.pop();});
  try { parser.write(xml).close(); } catch { uncertain(); }
  const sale=actions[0];
  if (!seen || tx.get('transaction_id')!==transaction || tx.get('order_id')!==claim.attempt.reference ||
      tx.get('currency')!=='CAD' || !processor || tx.get('processor_id')!==processor ||
      !['complete','pendingsettlement'].includes(tx.get('condition')) ||
      [tx,envelope].some(m=>(m.has('merchant_id') && m.get('merchant_id')!=='1373228') ||
        ['test_mode','test_mode_enabled'].some(k=>m.has(k)&&!['0','false','disabled'].includes(m.get(k)))) ||
      (claim.cycle>1 && tx.has('initial_transaction_id') && tx.get('initial_transaction_id')!==claim.initial_transaction_id) ||
      actions.length<1 || actions.length>2 || sale.get('action_type')!=='sale' ||
      sale.get('amount')!==decimal(claim.amount_cents) ||
      (actions.length===2 && (actions[1].get('action_type')!=='settle' || tx.get('condition')!=='complete' ||
        (actions[1].has('amount') && actions[1].get('amount')!==decimal(claim.amount_cents)))) ||
      actions.some(a=>a.get('success')!=='1'||(a.has('response_code')&&a.get('response_code')!=='100'))) uncertain();
  return true;
}

function validateClaim(claim, action, input) {
  const price=prices.get(claim?.plan_code), a=claim?.attempt, start=action==='start';
  if (!price || !a || claim.action!==action || !uuid(claim.schedule_id) ||
      (action!=='due' && claim.schedule_id!==input.schedule_id) ||
      !Number.isInteger(claim.cycle) || claim.cycle<1 || start!==(claim.cycle===1) ||
      !uuid(a.id) || !uuid(a.reference) || !uuid(a.payment_request_id) || !uuid(a.installment_id) ||
      a.status!=='processing' || a.purpose!=='sale' || a.provider_mode!=='live' || a.currency!=='CAD' ||
      a.original_attempt_id || a.provider_transaction_id || a.membership_id || a.vault_id ||
      a.amount_cents!==price[0] || claim.amount_cents!==price[0] || claim.months!==price[1] ||
      !['AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','SK','YT'].includes(claim.region) ||
      !claim.payer_email || !(Date.parse(claim.expires_at)>Date.now()) ||
      (start ? (claim.vault_id || claim.initial_transaction_id || input.plan_code!==claim.plan_code ||
       input.amount_cents!==price[0] || input.months!==price[1] || input.actor_email!==claim.payer_email) :
       (!claim.vault_id || !claim.initial_transaction_id))) reject();
}

// Only use runtime metadata supplied by Netlify, never browser headers.
// A preview, an unpublished deploy or a contradictory environment must stop.
export function managedCadEnvironment(env,context) {
  const trusted={SITE_ID:context?.site?.id,CONTEXT:context?.deploy?.context};
  if(context?.deploy?.published!==true || trusted.CONTEXT!=='production' ||
      trusted.SITE_ID!=='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' ||
      Object.entries(trusted).some(([name,value])=>env.get(name)!=null && env.get(name)!==value)) {
    reject('payments_unavailable',503);
  }
  return {get:name=>Object.hasOwn(trusted,name)?trusted[name]:env.get(name)};
}

export function managedCadApp(env, fetcher=fetch) {
  const {origin: configured,url}=paymentEnvironment(env);
  const rpc=paymentRpc(env,fetcher);
  const command=(action,data)=>rpc('managed_cad_command',{p_action:action,p_data:data});
  // Schedule setup is independently opt-in. It cannot authorize a card,
  // enable collection, resume a paused mandate or dispatch a gateway call.
  function setupAvailable(action) {
    return ['assign','summary','pause','cancel'].includes(action) &&
      env.get('RVA_MANAGED_SETUP_ENABLED')==='true' && configured===origin &&
      env.get('CONTEXT')==='production' && env.get('SITE_ID')==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
      env.get('RVA_PAYMENT_GATEWAY')==='nmi' && paymentMode(env)==='live' &&
      !!env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY')?.trim() &&
      !!env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY')?.trim();
  }
  function available() {
    try {
      return configured===origin && env.get('RVA_MANAGED_SETUP_ENABLED')!=='true' &&
        env.get('RVA_MANAGED_COLLECTION_ENABLED')==='true' &&
        env.get('CONTEXT')==='production' && env.get('SITE_ID')==='ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06' &&
        env.get('RVA_PAYMENT_GATEWAY')==='nmi' && requireEnrollmentNmi(env,'CAD')==='live' &&
        !!env.get('RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY')?.trim() &&
        !!env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY')?.trim();
    } catch {
      return false;
    }
  }

  async function collect(action,input,token) {
    if(!available() || requireEnrollmentNmi(env,'CAD')!=='live') reject('payments_unavailable',503);
    const renewal=action!=='start';
    if(renewal && !renewalEnabled(env,action)) reject('payments_unavailable',503);
    const claim=renewal
      ? await rpc('managed_cad_renewal_claim',{p_action:action,p_data:input})
      : await command(action,input);
    if(action==='due' && claim===null) return {processed:0};
    validateClaim(claim,action,input);
    if(renewal) validateRenewal(claim,action,input);
    const provider=gateway(env,fetcher);
    const outcome=await recordNmiOutcome((op,data)=>command(op,{...data,query_verified:data.status==='paid'}),
      claim.attempt,async()=>{
        const sale=await provider.sale({
          amountCents:claim.amount_cents,currency:'CAD',reference:claim.attempt.reference,
          billing:{country:'CA',state:claim.region},email:claim.payer_email,
          ...(action==='start' ? {paymentToken:token,saveCard:true} :
            {vaultId:claim.vault_id,initialTransactionId:claim.initial_transaction_id}),
        });
        if(sale.status==='failed') return sale;
        if(sale.status!=='paid' || !sale.provider_transaction_id ||
          sale.provider_transaction_id===claim.initial_transaction_id || (action==='start' && !sale.vault_id)) uncertain();
        try {
          const reply=await fetcher('https://secure.nmi.com/api/query.php',{
            method:'POST',redirect:'error',credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(7000),
            body:new URLSearchParams({security_key:env.get('RVA_NMI_LIVE_API_KEY'),transaction_id:sale.provider_transaction_id}),
          });
          if(reply.status!==200 || reply.redirected) uncertain();
          verifyManagedQuery(await reply.text(),claim,sale.provider_transaction_id,env.get('RVA_NMI_LIVE_CAD_PROCESSOR_ID'));
        } catch { uncertain(); }
        return sale;
      });
    // A successful request still needs the linked signed webhook.
    return {processed:1,status:outcome?.status==='failed'?'declined':'processing'};
  }

  return {
    async worker() {
      return renewalEnabled(env,'due') && available() ? collect('due',{}) : {processed:0};
    },
    async handle(request) {
      const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
      try {
        const route=new URL(request.url), action=route.pathname.split('/').at(-1);
        const collecting=available();
        if(!collecting && !setupAvailable(action)) reject('payments_unavailable',503);
        if(route.origin!==origin || request.method!=='POST' || request.headers.get('origin')!==origin ||
          !['summary','assign','start','retry','pause','resume','cancel'].includes(action)) reject('request_not_allowed',403);
        if(action==='retry' && (!renewalEnabled(env,'retry') || route.search ||
            route.pathname!=='/api/payments/managed/retry')) reject('payments_unavailable',503);
        const auth=request.headers.get('authorization');
        if(!auth?.startsWith('Bearer ') || auth.length<=7) reject('sign_in_required',401);
        const raw=await request.text();
        if(raw.length>4096) reject('invalid_request',400);
        const data=JSON.parse(raw);
        const fields=action==='assign' ? ['membership_id','agreement_id'] :
          action==='summary' && data && !Object.hasOwn(data,'schedule_id') ? [] : ['schedule_id'];
        if(action==='retry') fields.push('prior_decline');
        const accepted=action==='start' ? [...fields,'payment_token','consent','saved_method_consent',
          'plan_code','amount_cents','months'] : fields;
        if(!data || typeof data!=='object' || Array.isArray(data) || fields.some(f=>!uuid(data[f])) ||
           Object.keys(data).some(f=>!accepted.includes(f))) reject('invalid_request',400);
        const verified=await fetcher(url+'/auth/v1/user',{headers:{Authorization:auth,
          apikey:env.get('RVA_PAYMENTS_SUPABASE_ANON_KEY')},redirect:'error',signal:AbortSignal.timeout(8000)});
        if(!verified.ok || verified.redirected) reject('verified_sign_in_required',403);
        const user=await verified.json();
        if(!uuid(user.id) || !user.email_confirmed_at || user.is_anonymous || !user.email) reject('verified_sign_in_required',403);
        if(action==='retry' && (user.is_anonymous!==false || user.deleted_at ||
            !Number.isFinite(Date.parse(user.email_confirmed_at)))) reject('verified_sign_in_required',403);
        const {payment_token:token,...input}=data;
        Object.assign(input,{actor_id:user.id,actor_email:user.email.toLowerCase()});
        if(action==='start') {
          if(input.consent!==true || input.saved_method_consent!==true) reject('consent_required',400);
          if(!validNmiToken(token)) reject('invalid_payment_method',400);
          const price=prices.get(input.plan_code);
          if(!price || input.amount_cents!==price[0] || input.months!==price[1]) reject('plan_not_available');
        }
        if(['start','retry'].includes(action)) return reply(await collect(action,input,token));
        const record=await command(action,input);
        const price=prices.get(record?.plan_code);
        if(!price || !uuid(record.schedule_id) || (input.schedule_id && input.schedule_id!==record.schedule_id) ||
            record.amount_cents!==price[0] || record.months!==price[1] || record.currency!=='CAD') reject('plan_not_available');
        // Never forward an unreviewed RPC payload or private payment reference.
        const result=Object.fromEntries(['schedule_id','plan_code','amount_cents','months','currency','cycle',
          'state','due_at','projected_renewal','can_start'].map(key=>[key,record[key]]));
        if(!collecting) {
          result.can_start=false;
          result.projected_renewal=null;
        }
        if(action==='summary' && result.state==='pending' && result.can_start===true) {
          if(requireEnrollmentNmi(env,'CAD')!=='live') reject('payments_unavailable',503);
          return reply({...result,card:gateway(env,fetcher).cardForm('CAD')});
        }
        return reply(result);
      } catch(error) {
        return error instanceof PaymentError ? reply({error:error.code},error.status) : reply({error:'request_unavailable'},503);
      }
    },
  };
}
