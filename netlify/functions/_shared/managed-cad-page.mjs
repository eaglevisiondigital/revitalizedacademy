// Immutable strings only. No server configuration, contact, agreement, or URL
// fragment is interpolated in the response. All personal data require the RPC.
const html=`<!doctype html>
<html lang="en-CA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>Membership payments | ReVitalized Academy</title>
  <link rel="stylesheet" href="/pay/payment.css?v=103">
  <script src="/runtime-config.js"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/dist/umd/supabase.min.js"></script>
  <script defer src="/pay/nmi-card.js"></script>
  <script defer src="/membership-payments/portal.js"></script>
</head>
<body>
<main class="payment-page">
  <a href="/"><img class="payment-logo" src="/assets/images/revitalized-logo-dark-approved.png" alt="ReVitalized Academy"></a>
  <h1 id="title">Membership payments</h1>
  <p id="payment-status" role="status" aria-live="polite">Checking your membership…</p>
  <p id="login" hidden><a id="login-link" href="/member/" target="_blank" rel="noopener noreferrer">Sign in</a>, then return to this page and refresh.</p>
  <section id="review" hidden>
    <h2>Holistic Foundations</h2>
    <p class="payment-price" id="charge"></p>
    <p class="payment-disclosure" id="terms"></p>
    <p class="payment-date" id="due"></p>
    <form id="approvals" hidden autocomplete="off">
      <fieldset id="payment-consent">
        <legend>Payment approvals</legend>
        <label><input type="checkbox" required id="payment"> <span id="debit"></span></label>
        <label><input type="checkbox" required id="saved"> I authorize secure storage and use of my card for these recurring membership payments.</label>
        <button type="submit" id="continue">Continue to secure card entry</button>
      </fieldset>
    </form>
    <div id="card"></div>
    <p><button id="cancel" type="button" hidden>Cancel future payments</button></p>
  </section>
  <form id="staff" hidden autocomplete="off">
    <p>Use the membership and signed agreement from the same assigned contact. The member reviews and approves payment separately.</p>
    <label>Membership ID <input id="member" required maxlength="36"></label>
    <label>Signed agreement ID <input id="agreement" required maxlength="36"></label>
    <button id="assign" type="submit">Assign payment schedule</button>
    <p><a id="review-link" hidden>Member review page</a></p>
  </form>
  <button id="refresh" type="button">Refresh status</button>
</main>
</body></html>`;

const browser=String.raw`(() => {
  'use strict';
  const byId=id=>document.getElementById(id);
  const status=byId('payment-status');
  const staff=location.hash==='#assign';
  const uuid=id=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id);
  const fragment=location.hash.slice(1);
  const states={
    pending:'Your payment schedule is ready to review.',
    active:'Your payments are active.',
    paused:'Your payments are paused.',
    past_due:'A payment is overdue. Please contact ReVitalized Academy.',
    cancelled:'Future payments have been cancelled.',
    processing:'Payment confirmation is pending. Refresh the status before taking another action.',
    review:'This payment needs review. Please contact ReVitalized Academy before trying again.',
  };
  const prices={
    holistic_foundations_monthly_99:[9900,1],holistic_foundations_3_month:[26700,3],
    holistic_foundations_6_month:[47400,6],holistic_foundations_annual:[82800,12],
  };
  let client,member,schedule,busy=false,revision=0,unmount;
  const validPrice=s=>Object.hasOwn(prices,s.plan_code) && s.currency==='CAD' &&
    s.amount_cents===prices[s.plan_code][0] && s.months===prices[s.plan_code][1];
  const say=text=>{status.textContent=text;};
  function clearCard(){
    revision++;
    unmount?.();
    unmount=null;
    byId('continue').hidden=false;
  }
  function clear(){
    clearCard();
    byId('payment').checked=byId('saved').checked=false;
    for(const id of ['login','staff','review','approvals','cancel','review-link'])byId(id).hidden=true;
  }
  function requireLogin(){
    clear();
    byId('login').hidden=false;
    say(staff?'Sign in with your staff account.':'Sign in with your verified membership email.');
  }
  async function session(){
    const cfg=window.RVA_PUBLIC_CONFIG;
    if(!client){
      client=window.supabase.createClient(cfg.supabaseUrl,cfg.supabaseKey);
      client.auth.onAuthStateChange?.((event,active)=>{
        if(event==='SIGNED_OUT'||(member && active?.user?.id && active.user.id!==member))requireLogin();
      });
    }
    const user=(await client.auth.getSession()).data.session;
    if(!user?.access_token || !user.user?.id || (member && member!==user.user.id))throw Error('login');
    member=user.user.id;
    return user;
  }
  async function api(action,body){
    const user=await session();
    const response=await fetch('/api/payments/managed/'+action,{
      method:'POST',cache:'no-store',redirect:'error',credentials:'omit',
      headers:{Authorization:'Bearer '+user.access_token,'Content-Type':'application/json'},
      body:JSON.stringify(body),
    });
    if(response.status===401||response.status===403)throw Error('login');
    if(!response.ok)throw Error('unavailable');
    return response.json();
  }
  async function run(task,uncertain=false){
    if(busy)return;
    busy=true;
    const controls=['continue','refresh','cancel','assign','payment','saved'];
    controls.forEach(id=>byId(id).disabled=true);
    try{await task();}
    catch(error){
      clear();
      if(error.message==='login')requireLogin();
      else say(uncertain?'The result is unclear. Refresh your status and contact ReVitalized Academy before trying again.':
        'This schedule is unavailable. Check your account or contact ReVitalized Academy.');
    }finally{
      busy=false;
      controls.forEach(id=>byId(id).disabled=false);
    }
  }
  const date=value=>new Intl.DateTimeFormat('en-CA',{dateStyle:'long',timeZone:'UTC'}).format(new Date(value));
  function render(s){
    clear();
    if(!uuid(s.schedule_id)|| (schedule && s.schedule_id!==schedule.schedule_id) ||
       (fragment && s.schedule_id!==fragment) || !Object.hasOwn(states,s.state) || !validPrice(s))throw Error();
    schedule=s;
    const amount='CA$'+s.amount_cents/100;
    const period=s.months===1?'every month':'every '+s.months+' months';
    say(states[s.state]);
    byId('charge').textContent=amount+' '+period;
    byId('terms').textContent=s.months===1?'Three-month minimum. Three monthly payments total CA$297.':
      'Each payment covers '+s.months+' months in advance. The minimum term is '+s.months+' months.';
    byId('due').textContent=s.due_at && !['processing','review','cancelled'].includes(s.state)?
      (s.state==='paused'?'Paused billing date':'Payment due')+' on '+date(s.due_at)+'.':'';
    if(s.state==='pending'){
      const ready=s.can_start===true && Number.isFinite(Date.parse(s.projected_renewal)) && s.card?.mode==='live' && s.card.gateway==='nmi' && s.card.tokenizationKey;
      byId('due').textContent=ready?amount+' due on approval. If paid today, the first renewal is scheduled for '+
        date(s.projected_renewal)+' (UTC).':'The first payment is due on approval. Payment is not currently available.';
      byId('debit').textContent='I authorize '+amount+' today and '+amount+' '+period+' until I cancel future payments.';
      byId('approvals').hidden=!ready;
    }
    byId('cancel').hidden=['processing','cancelled'].includes(s.state);
    byId('review').hidden=false;
  }
  async function refresh(){
    clear();
    if(staff){
      await session();
      byId('staff').hidden=false;
      say('Only Financial staff with contact access can assign a schedule.');
      return;
    }
    const id=schedule?.schedule_id||fragment;
    if(id&&!uuid(id))throw Error();
    render(await api('summary',id?{schedule_id:id}:{}));
  }
  const approved=()=>!byId('approvals').hidden && byId('payment').checked && byId('saved').checked;
  for(const id of ['saved','payment'])byId(id).addEventListener('change',clearCard);
  byId('approvals').addEventListener('submit',event=>{
    event.preventDefault();
    if(!approved()||busy||unmount)return;
    run(async()=>{
      clearCard();
      const seq=revision, s=schedule;
      if(s.state!=='pending'||!validPrice(s)||s.can_start!==true)throw Error();
      byId('continue').hidden=true;
      const close=await window.RVANmiCard.mount(byId('card'),s.card,{
        buttonLabel:'Pay CA$'+s.amount_cents/100+' and start membership payments',
        onToken:async token=>{
          if(seq!==revision||busy||!approved())return;
          clear();
          say(states.processing);
          await run(async()=>{
            await api('start',{schedule_id:s.schedule_id,payment_token:token,plan_code:s.plan_code,
              amount_cents:s.amount_cents,months:s.months,consent:true,saved_method_consent:true});
            await refresh();
          },true);
        },
      });
      if(seq===revision)unmount=close;else close();
    });
  });
  byId('cancel').addEventListener('click',()=>{
    if(!schedule||busy||byId('cancel').hidden)return;
    if(!window.confirm('Cancel future payments for this schedule? This does not refund past payments or change your signed agreement.'))return;
    clear();
    run(async()=>render(await api('cancel',{schedule_id:schedule.schedule_id})),true);
  });
  byId('staff').addEventListener('submit',event=>{
    event.preventDefault();
    if(!staff||busy||byId('staff').hidden)return;
    const membership_id=byId('member').value.trim(),agreement_id=byId('agreement').value.trim();
    if(!uuid(membership_id)||!uuid(agreement_id))return say('Check both IDs before assigning.');
    run(async()=>{
      const result=await api('assign',{membership_id,agreement_id});
      if(!uuid(result.schedule_id)||result.state!=='pending'||!validPrice(result))throw Error();
      const link=byId('review-link');
      link.href='/membership-payments/#'+result.schedule_id;
      link.hidden=false;
      byId('assign').hidden=true;
      say('Schedule assigned for CA$'+result.amount_cents/100+'. Share the review page only with the assigned payer. No payment was taken.');
    },true);
  });
  if(staff){
    byId('title').textContent='Assign membership payments';
    byId('login-link').href='/portal/';
  }
  window.addEventListener('hashchange',()=>location.reload());
  window.addEventListener('pagehide',clear);
  byId('refresh').addEventListener('click',()=>run(refresh));
  run(refresh);
})();`;

export function managedCadPage(request) {
  const url=new URL(request.url);
  const script=url.pathname==='/membership-payments/portal.js';
  if(url.origin!=='https://revitalizedacademy.com' || request.method!=='GET' || url.search ||
      !(script || ['/membership-payments','/membership-payments/'].includes(url.pathname)))return new Response(null,{status:404});
  return new Response(script?browser:html,{headers:{
    'Content-Type':script?'text/javascript; charset=utf-8':'text/html; charset=utf-8',
    'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'X-Frame-Options':'DENY','X-Robots-Tag':'noindex, nofollow',
    'Content-Security-Policy':"default-src 'self'; script-src 'self' https://cdn.jsdelivr.net https://secure.nmi.com; style-src 'self' 'unsafe-inline'; connect-src 'self' https://voalfpxiyznnqfcqcymd.supabase.co https://secure.nmi.com; frame-src https://secure.nmi.com; form-action 'none'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  }});
}
