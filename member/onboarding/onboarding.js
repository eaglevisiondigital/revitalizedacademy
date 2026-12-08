/* Verified email + the existing secure enrollment claim; no new draft/token architecture. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const params=new URLSearchParams(location.hash.slice(1));let enrollment=params.get('enroll'),invitation=params.get('invite');
  if(enrollment||invitation)history.replaceState(null,'',location.pathname);
  if(!window.RVA_ENV){el('status').textContent='Account configuration unavailable. Please contact support.';return;}
  const client=window.supabase.createClient(window.RVA_ENV.supabaseUrl,window.RVA_ENV.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  let epoch=0,identity=null,busy=false,loadRun=0;
  const accountLinks = el('member-account-links');
  const paidLinks = el('member-paid-links');
  const linkedStates = new Set(['ready', 'invited', 'onboarding', 'active', 'payment_suspended']);
  function showMemberLinks(context) {
    const linked = linkedStates.has(context?.access_state);
    if (accountLinks) accountLinks.hidden = !linked;
    if (paidLinks) paidLinks.hidden = !linked || context.full_access !== true;
  }
  function status(text,error=false){el('status').textContent=text;el('status').className=error?'error':'';}
  function panel(id){for(const key of ['auth-panel','signup-confirmation','recovery-panel','recovery-confirmation','account-panel'])el(key).hidden=key!==id;}
  function clearPrivate(){epoch++;loadRun++;showMemberLinks();el('agreements').replaceChildren();el('enrollments').replaceChildren();el('account-email').textContent='';el('password').value='';panel('auth-panel');}
  async function rpc(name,args){const r=await client.rpc(name,args);if(r.error)throw r.error;return r.data;}
  async function action(button,work){if(busy)return;const run=epoch;busy=true;button.disabled=true;try{await work();}catch(error){if(run===epoch)status(error.message||'Unable to complete this action.',true);}finally{button.disabled=false;busy=false;}}
  function renderAgreement(a){
    const card=node('article');card.append(node('h3',a.name+' · '+a.template_version),node('p',a.status==='signed'?'Agreement Signed':a.accepted_signatures+' of '+a.required_client_signatures+' adult signatures recorded'));
    const details=node('details'),summary=node('summary','Review Full Agreement'),copy=node('div',a.content_text);copy.className='agreement-copy';copy.tabIndex=0;details.append(summary,copy);card.append(details);
    if(a.signer_role&&!a.already_signed&&!['signed','waived','declined'].includes(a.status)){
      const form=node('form'),label=node('label','Your full legal name'),name=node('input');name.required=true;name.minLength=2;name.maxLength=240;name.autocomplete='name';label.append(name);
      const acceptance=node('label'),check=node('input');check.type='checkbox';check.required=true;acceptance.className='acceptance';acceptance.append(check,document.createTextNode('I am an adult, have reviewed this agreement, accept its terms, and am signing for myself.'));
      const submit=node('button','Sign Agreement');submit.type='submit';form.append(label,acceptance,submit);
      form.addEventListener('submit',event=>{event.preventDefault();if(!form.reportValidity())return;const run=epoch,user=identity;action(submit,async()=>{await rpc('sign_client_agreement_atomic',{p_client_agreement_id:a.client_agreement_id,p_signatures:[{signer_role:a.signer_role,signer_name:name.value.trim()}],p_expected_content_hash:a.content_hash,p_user_agent:navigator.userAgent});if(run!==epoch||identity!==user)return;await load('Your signature was recorded.');});});card.append(form);
    }
    return card;
  }
  function renderEnrollment(enrollment, fullAccess, paymentLink){
    const card=node('article');
    card.append(node('h2',enrollment.program_name));
    if(enrollment.amount_cents!=null && /^[A-Z]{3}$/.test(enrollment.currency||'')){
      const price=new Intl.NumberFormat(undefined,{style:'currency',currency:enrollment.currency,currencyDisplay:'code'}).format(enrollment.amount_cents/100);
      card.append(node('p',price+(enrollment.billing_choice==='monthly'?' / month':' pay in full')));
    }
    if(enrollment.requirements_complete===true && enrollment.payment_satisfied===true){
      card.append(node('h3','Enrollment Complete'));
      if(fullAccess===true){
        const dashboard=node('a','Open Member Dashboard');
        dashboard.href='/member/';
        card.append(dashboard);
      }
    }else if(enrollment.payment_satisfied===true){
      card.append(node('h3',enrollment.payment_status==='waived'?'Payment Requirement Satisfied':'Payment Confirmed'),
        node('p','Review the agreement status below to complete enrollment.'));
    }else{
      card.append(node('h3','Payment Required'));
      if (paymentLink) {
        const link = node('a','Continue to payment');
        link.href = paymentLink;
        card.append(link);
      } else {
        card.append(node('p','Awaiting Payment. Use the private payment link from ReVitalized Academy, then refresh your status here.'));
      }
      if(enrollment.billing_choice==='monthly')card.append(node('p','Your checkout link shows the first payment and monthly billing terms.'));
    }
    return card;
  }
  async function enrollmentPaymentLinks(user, enrollments) {
    const links = new Map();
    if (window.RVA_ENV.backofficeEnrollmentEnabled !== true || !user.email_confirmed_at ||
        !enrollments.some(record => record.activation_id && record.payment_satisfied === false)) return links;

    const {data: {session}} = await client.auth.getSession();
    if (!session?.access_token || session.user?.id !== user.id) return links;
    const response = await fetch('/api/payments/enrollment-deliveries', {
      method: 'POST', cache: 'no-store', redirect: 'error',
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + session.access_token},
      body: '{}',
    });
    if (!response.ok) throw Error('Enrollment delivery is unavailable.');
    const deliveries = await response.json();
    if (!Array.isArray(deliveries)) throw Error('Invalid enrollment delivery response.');
    const prefix = location.origin + '/pay/';
    for (const delivery of deliveries) {
      if (typeof delivery?.url !== 'string' || !delivery.url.startsWith(prefix)) continue;
      const token = delivery.url.slice(prefix.length);
      if (/^[A-Za-z0-9_-]{43}$/.test(token)) links.set(delivery.activation_id, '/pay/' + token);
    }
    return links;
  }
  async function load(message='Account status loaded.'){
    const serial=++loadRun,run=epoch;
    const {data,error}=await client.auth.getUser();if(serial!==loadRun||run!==epoch)return;
    if(error||!data.user){identity=null;clearPrivate();status('Sign in or create your own account to continue.');return;}
    const user=data.user;if(identity&&identity!==user.id)clearPrivate();identity=user.id;const currentEpoch=epoch;
    el('account-email').textContent=user.email||'';
    try{
      if((enrollment||invitation)&&!user.email_confirmed_at){panel('auth-panel');status('Verify your email, then reopen the original invitation.');return;}
      if(enrollment){await rpc('claim_onboarding_enrollment',{p_token:enrollment});enrollment=null;}
      if(invitation){await rpc('redeem_secondary_signer_invitation',{p_token:invitation});invitation=null;}
      const context=await rpc('my_onboarding_context');if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      const enrollments = context.enrollments || [];
      const links = await enrollmentPaymentLinks(user, enrollments).catch(() => null);
      if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      el('enrollments').replaceChildren();el('agreements').replaceChildren();showMemberLinks(context);panel('account-panel');
      if(['inactive','suspended'].includes(context.access_state)){el('enrollments').append(node('h2','Your membership is '+context.access_state),node('p','Contact ReVitalized Academy to review your account status.'));status('Account signed in. Member access is '+context.access_state+'.');return;}
      if(!context.enrollments?.length&&!context.agreements?.length){el('enrollments').append(node('h2','Open your enrollment invitation'),node('p','Reopen the original private invitation after verifying your email. If you need a new invitation, contact ReVitalized Academy.'));}
      for (const enrollment of enrollments) {
        const link = enrollment.payment_satisfied === false ? links?.get(enrollment.activation_id) : null;
        el('enrollments').append(renderEnrollment(enrollment, context.full_access, link));
      }
      if (links === null) el('enrollments').append(node('p','Unable to check for new payment links. Refresh Status to try again.'));
      for(const a of context.agreements||[])el('agreements').append(renderAgreement(a));
      if(!context.agreements?.length)el('agreements').append(node('p','No issued agreements are available. Reopen your original invitation or contact ReVitalized Academy.'));
      status(message);
    }catch(error){if(currentEpoch!==epoch||serial!==loadRun)return;clearPrivate();status(error.message||'Unable to load your enrollment. Reopen the original invitation.',true);}
  }
  el('login-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(el('sign-in'),async()=>{status('Signing in…');const r=await client.auth.signInWithPassword({email:el('email').value.trim().toLowerCase(),password:el('password').value});if(r.error)throw r.error;await load();});});
  el('create-account').addEventListener('click',()=>{if(!el('login-form').reportValidity())return;if(el('password').value.length<10){status('Choose a password with at least 10 characters.',true);return;}action(el('create-account'),async()=>{const email=el('email').value.trim().toLowerCase(),run=epoch;const r=await client.auth.signUp({email,password:el('password').value,options:{emailRedirectTo:window.RVA_ENV.appOrigin+'/member/onboarding/'}});if(r.error)throw r.error;if(run!==epoch)return;el('password').value='';if(r.data.session){await load();return;}el('signup-email').textContent=email;panel('signup-confirmation');status('Check your email to confirm your account.');el('signup-confirmation').focus();});});
  for(const id of ['back-to-sign-in','recovery-back','recovery-confirmation-back'])el(id).addEventListener('click',()=>{panel('auth-panel');status('Sign in with the email on your invitation.');});
  el('open-recovery').addEventListener('click',()=>{panel('recovery-panel');el('recovery-email').value=el('email').value;el('recovery-email').focus();});
  el('recovery-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(event.target.querySelector('button'),async()=>{const r=await client.functions.invoke('member-password-reset',{body:{email:el('recovery-email').value.trim().toLowerCase()}});if(r.error)throw Error('Unable to request a reset email. Please try again.');panel('recovery-confirmation');status('Reset request received. Check your email.');el('recovery-confirmation').focus();});});
  el('refresh').addEventListener('click',()=>action(el('refresh'),load));
  el('sign-out').addEventListener('click',async()=>{enrollment=null;invitation=null;identity=null;clearPrivate();try{const r=await client.auth.signOut();status(r.error?'Sign-out could not be completed. Please close this tab and retry.':'Signed out.',!!r.error);}catch{status('Sign-out could not be completed. Please close this tab and retry.',true);}});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){identity=null;enrollment=null;invitation=null;clearPrivate();status('Signed out.');}else if(session?.user?.id&&identity&&identity!==session.user.id){identity=null;clearPrivate();setTimeout(load,0);}});
  load();
})();
