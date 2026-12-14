/* Verified email + the existing secure enrollment claim; no new draft/token architecture. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const params=new URLSearchParams(location.hash.slice(1));let enrollment=params.get('enroll'),invitation=params.get('invite');
  let confirmation=params.get('confirm');
  const memberLogin=!enrollment&&!invitation&&confirmation===null&&!location.hash.startsWith('#payment');
  if(enrollment||invitation||confirmation!==null)history.replaceState(null,'',location.pathname);
  if(!window.RVA_ENV){el('status').textContent='Account configuration unavailable. Please contact support.';return;}
  const client=window.supabase.createClient(window.RVA_ENV.supabaseUrl,window.RVA_ENV.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  let epoch=0,identity=null,busy=false,loadRun=0;
  function status(text,error=false){el('status').textContent=text;el('status').className=error?'error':'';}
  function panel(id){
    const title=document.querySelector('main h1');
    title.hidden=false;
    if(id==='auth-panel'){
      const invited=Boolean(enrollment||invitation);
      el('create-account').hidden=!invited;
      for(const p of el('auth-panel').querySelectorAll('p'))p.hidden=!invited;
    }
    title.textContent=memberLogin&&id==='auth-panel'?'Member Sign In':'Enrollment & Signature Center';
    for(const key of ['auth-panel','signup-confirmation','recovery-panel','recovery-confirmation','account-panel'])el(key).hidden=key!==id;
  }
  function clearPrivate(){epoch++;loadRun++;el('agreements').replaceChildren();el('enrollments').replaceChildren();el('account-email').textContent='';el('password').value='';panel('auth-panel');}
  async function rpc(name,args){const r=await client.rpc(name,args);if(r.error)throw r.error;return r.data;}
  async function action(button,work){if(busy)return;const run=epoch;busy=true;button.disabled=true;try{await work();}catch(error){if(run===epoch)status(error.message||'Unable to complete this action.',true);}finally{button.disabled=false;busy=false;}}
  function needsSignature(a){
    return ['sent','viewed'].includes(a.status)&&!a.already_signed&&
      ['primary_client','secondary_client'].includes(a.signer_role)&&
      Boolean(a.client_agreement_id&&a.content_hash&&a.content_text?.trim());
  }
  function renderAgreement(a){
    const card=node('article');card.append(node('h3',a.name+' · '+a.template_version),node('p',a.status==='signed'?'Agreement Signed':a.status==='waived'?'Signature requirement waived':a.accepted_signatures+' of '+a.required_client_signatures+' adult signatures recorded'));
    const copy=node('div',a.content_text);
    copy.className='agreement-copy';copy.tabIndex=0;
    if(!needsSignature(a)){
      const details=node('details');
      details.append(node('summary','Review Full Agreement'),copy);
      card.append(details);
    }else{
      const review=node('button','Review and Sign Agreement'),panel=node('div');
      review.type='button';review.className='agreement-action';
      panel.id='agreement-review-'+a.client_agreement_id;
      panel.hidden=true;
      review.setAttribute('aria-controls',panel.id);
      review.setAttribute('aria-expanded','false');
      card.append(review,panel);
      const form=node('form'),label=node('label','Your full legal name'),name=node('input');name.required=true;name.minLength=2;name.maxLength=240;name.autocomplete='name';label.append(name);
      const acceptance=node('label'),check=node('input');check.type='checkbox';check.required=true;acceptance.className='acceptance';acceptance.append(check,document.createTextNode('I am an adult, have reviewed this agreement, accept its terms, and am signing for myself.'));
      const submit=node('button','Sign Agreement');submit.type='submit';form.append(label,acceptance,submit);
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if(!form.isConnected||!form.reportValidity())return;
        const run=epoch,user=identity;
        action(submit,async()=>{
          await rpc('sign_client_agreement_atomic',{
            p_client_agreement_id:a.client_agreement_id,
            p_signatures:[{signer_role:a.signer_role,signer_name:name.value.trim()}],
            p_expected_content_hash:a.content_hash,p_user_agent:navigator.userAgent
          });
          if(run!==epoch||identity!==user)return;
          await load('Your signature was recorded.');
          if(run===epoch&&identity===user&&!el('agreements').querySelector('form')){
            const next=el('enrollments').querySelector('a[href="/member/intake/"]')||el('status');
            if(next===el('status'))next.tabIndex=-1;
            next.focus();
          }
        });
      });
      panel.append(copy,form);
      review.addEventListener('click',()=>{
        panel.hidden=!panel.hidden;
        review.setAttribute('aria-expanded',String(!panel.hidden));
        if(!panel.hidden){
          name.focus({preventScroll:true});
          form.scrollIntoView?.({block:'nearest'});
        }
      });
    }
    return card;
  }
  function presentAgreements(agreements,message){
    const list=el('agreements'),heading=list.previousElementSibling;
    const pending=agreements.filter(needsSignature);
    if(pending.length){
      list.after(el('enrollments'));
      status('Review and sign your agreement to continue.');
    }else{
      heading.before(el('enrollments'));
      status(message);
    }
    for(const a of [...pending,...agreements.filter(a=>!needsSignature(a))])list.append(renderAgreement(a));
    if(pending.length)list.querySelector('.agreement-action').focus({preventScroll:true});
    if(!agreements.length)list.append(node('p','No issued agreements are available for this account.'));
  }
  function showExternalPayment(card,enrollment){
    const plan=enrollment.external_payment;
    const {paid_cents:paid,threshold_cents:target,total_cents:total}=plan;
    if(!/^[A-Z]{3}$/.test(plan.currency||'')||![paid,target,total].every(Number.isSafeInteger)||
        !Array.isArray(plan.deposit_schedule)||!Array.isArray(plan.schedule)){
      card.append(node('p','Contact ReVitalized Academy to confirm your external payment schedule.'));
      return;
    }
    const format=new Intl.NumberFormat(undefined,{style:'currency',currency:plan.currency,currencyDisplay:'code'});
    const money=cents=>format.format(cents/100);
    const depositMet=plan.threshold_met===true&&enrollment.payment_satisfied===true;
    card.append(node('h3',paid===total?'Paid in full externally':depositMet?'Deposit paid externally':'Deposit in progress'),
      node('p',money(paid)+' paid externally. Total '+money(total)+'.'),
      node('p','Deposit progress · '+money(Math.min(paid,target))+' of '+money(target)));
    if(!depositMet){
      card.append(node('p','Access opens once your agreement is signed and the full deposit has been recorded.'));
    }
    // The original schedules remain fixed as staff record subsequent receipts.
    function schedule(title,rows,frequency){
      if(!rows.length)return;
      const cadence={weekly:'weekly',biweekly:'every two weeks',monthly:'monthly'}[frequency];
      const amounts=rows.map(row=>row.amount_cents),min=Math.min(...amounts),max=Math.max(...amounts);
      const range=money(min)+(min===max?'':'–'+money(max));
      const details=node('details'),list=node('ol');
      details.append(node('summary',title+' · '+rows.length+' × '+range+' '+cadence+' starting '+rows[0].due_date),list);
      for(const row of rows)list.append(node('li',row.due_date+' · '+money(row.amount_cents)));
      card.append(details);
    }
    schedule('Deposit schedule',plan.deposit_schedule,plan.deposit_frequency);
    schedule('Balance schedule',plan.schedule,plan.frequency);
  }
  function showProgramCopy(card, pendingCopy){
    if(!pendingCopy)return;
    const title=card.lastElementChild;
    pendingCopy.then(packageCopy=>{
      if(!packageCopy||!card.isConnected)return;
      const copy=document.createDocumentFragment();
      if(packageCopy.description){
        const description=node('p',packageCopy.description);
        description.style.whiteSpace='pre-line';
        description.style.overflowWrap='anywhere';
        copy.append(description);
      }
      if(Array.isArray(packageCopy.inclusions) && packageCopy.inclusions.length){
        const list=node('ul');
        list.style.overflowWrap='anywhere';
        for(const item of packageCopy.inclusions)list.append(node('li',item));
        copy.append(node('h3',"What's included"),list);
      }
      title.after(copy);
    });
  }
  // The legacy context calls every recurring Foundations tier "monthly".
  // A three-month commitment can be billed as 3 × 89 or 1 × 267. Never
  // use the minimum commitment alone to choose a payment period.
  const foundationsPeriods=new Map([[8900,1],[9900,1],[10000,1],[26700,3],[47400,6],[82800,12]]);
  function billingMonths({program_code,currency,amount_cents,billing_interval_months}){
    const interval=Number(billing_interval_months);
    if(Number.isSafeInteger(interval)&&interval>1)return interval;
    if(program_code==='holistic-foundations'){
      if(currency==='CAD'||currency==='USD')return foundationsPeriods.get(amount_cents)??(interval===1?1:null);
      if(currency==='GBP'&&[8900,10000].includes(amount_cents))return 1;
    }
    return interval===1?1:null;
  }
  function enrollmentPrice(enrollment){
    const {program_code,currency,amount_cents,billing_choice,coverage_months}=enrollment;
    const price=currency+' '+(amount_cents/100).toFixed(2);
    const foundations=program_code==='holistic-foundations';
    const established=foundations&&billing_choice==='one_time'&&amount_cents===94800&&['CAD','USD'].includes(currency);
    if(billing_choice==='one_time'&&!established){
      return price+' pay in full'+(Number.isSafeInteger(coverage_months)&&coverage_months>0?' for '+coverage_months+(coverage_months===1?' month':' months'):'');
    }
    if(!established&&billing_choice!=='monthly')return price;
    const months=established?12:billingMonths(enrollment);
    if(!months)return price;
    if(months===1)return price+' / month';
    const total=price+' / '+months+' months';
    // Only the stored charge is payable. The equivalent rate is display-only.
    if(!foundations||!['CAD','USD'].includes(currency)||amount_cents%months!==0)return total;
    const rate=(currency==='CAD'?'CA$':'US$')+(amount_cents/months/100).toFixed(2);
    return total+' · '+rate+'/month\u00a0equivalent'+(established?'. One payment, no automatic renewal.':'');
  }
  function checkoutTerms(enrollment){
    const months=billingMonths(enrollment);
    const cadence={1:'monthly',3:'quarterly',6:'6-month',12:'annual'}[months]||(months?months+'-month':'');
    return 'Your checkout link shows the first payment and '+(cadence?cadence+' ':'')+'billing terms.';
  }
  // Only use a checkout supplied on this authenticated enrollment. Never
  // construct one from a request ID, a statement link or a URL parameter.
  function enrollmentCheckout(enrollment){
    if(!enrollment.activation_id||enrollment.payment_satisfied===true||
       !Number.isSafeInteger(enrollment.amount_cents)||enrollment.amount_cents<=0||
       !['pending','unpaid','failed','past_due','partially_paid'].includes(enrollment.payment_status)||
       ['suspended','inactive'].includes(enrollment.access_status))return null;
    const value=enrollment.payment_url||enrollment.checkout_url;
    const expires=enrollment.payment_link_expires_at??enrollment.checkout_expires_at;
    if(typeof value!=='string'||(expires!=null&&!(Date.parse(expires)>Date.now())))return null;
    const origin=window.RVA_ENV.appOrigin;
    const path=origin&&value.startsWith(origin+'/')?value.slice(origin.length):value;
    if(!/^\/pay\/[A-Za-z0-9_-]{43}$/.test(path))return null;
    return value;
  }
  function showPaymentAction(card,enrollment){
    const href=enrollmentCheckout(enrollment);
    card.append(node('h3','Payment Required'));
    if(!href){
      card.append(node('p','Awaiting Payment. ReVitalized Academy will send you a payment link.'));
      return;
    }
    const pay=node('a','Pay Now');
    pay.className='pay-now';pay.href=href;pay.referrerPolicy='no-referrer';
    card.append(node('p','Awaiting Payment. After you pay, refresh your status here.'),pay);
    if(enrollment.billing_choice==='monthly')card.append(node('p',checkoutTerms(enrollment)));
  }
  function renderEnrollment(enrollment, fullAccess, packages){
    const card=node('article');
    card.append(node('h2',enrollment.program_name));
    showProgramCopy(card,packages.get(enrollment.program_code));
    if(enrollment.external_payment){
      showExternalPayment(card,enrollment);
      if(enrollment.payment_satisfied!==true||enrollment.requirements_complete!==true)return card;
    }else if(enrollment.catalog_only===true){
      if(enrollment.payment_satisfied!==true){
        card.append(node('p','Your coach will confirm the payment schedule for this program.'));
        return card;
      }
    }else if(Number.isSafeInteger(enrollment.amount_cents) && /^[A-Z]{3}$/.test(enrollment.currency||'')){
      card.append(node('p',enrollmentPrice(enrollment)));
    }
    if(enrollment.requirements_complete===true && enrollment.payment_satisfied===true){
      card.append(node('h3','Enrollment Complete'));
      if(fullAccess===true){
        const dashboard=node('a','Open Member Dashboard');
        dashboard.href='/member/app/';
        card.append(dashboard);
      }
    }else if(enrollment.payment_satisfied===true){
      card.append(node('h3',enrollment.payment_status==='waived'?'Payment Requirement Satisfied':'Payment Confirmed'),
        node('p','Review the agreement status to complete enrollment.'));
    }else{
      showPaymentAction(card,enrollment);
    }
    return card;
  }
  async function load(message='Account status loaded.'){
    const serial=++loadRun,run=epoch;
    const {data,error}=await client.auth.getUser();if(serial!==loadRun||run!==epoch)return;
    if(error||!data.user){
      // Both entry paths serve the same account page. Keep private invitation
      // and payment entries in place, and use member login for a plain visit.
      if(memberLogin&&location.pathname==='/member/onboarding/')history.replaceState(null,'','/member/');
      identity=null;clearPrivate();status(enrollment||invitation?'Sign in or create your own account to continue.':'Sign in to continue.');return;
    }
    const user=data.user;if(identity&&identity!==user.id)clearPrivate();identity=user.id;const currentEpoch=epoch;
    el('account-email').textContent=user.email||'';
    try{
      if(!user.email_confirmed_at){clearPrivate();status('Verify your email to review your agreements.');return;}
      // Expired links must not hide agreements independently available to this account.
      try{
        if(enrollment)await rpc('claim_onboarding_enrollment',{p_token:enrollment});
        if(invitation)await rpc('redeem_secondary_signer_invitation',{p_token:invitation});
      }catch{
        message='This invitation is unavailable. Check the email on your invitation or contact ReVitalized Academy.';
      }
      enrollment=null;invitation=null;
      if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      const context=await rpc('my_onboarding_context');if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      // The server still decides paid access. Never skip an outstanding
      // signature, a co-signer's assignment or an explicit payment statement.
      if(context.full_access===true&&!(context.agreements||[]).some(needsSignature)&&
          location.hash!=='#agreements'&&!location.hash.startsWith('#payment')&&!['inactive','suspended'].includes(context.access_state)){
        location.replace('/member/app/');
        return;
      }
      // A failed optional copy lookup must not prevent signing or account access.
      const packages=new Map();
      if(context.enrollments?.some(item=>item.program_code)){
        const rows=rpc('my_program_packages').catch(()=>[]);
        for(const {program_code} of context.enrollments){
          packages.set(program_code,rows.then(data=>Array.isArray(data)&&data.find(row=>row?.program_code===program_code)));
        }
      }
      el('enrollments').replaceChildren();el('agreements').replaceChildren();panel('account-panel');
      if(['inactive','suspended'].includes(context.access_state)){el('enrollments').append(node('h2','Your membership is '+context.access_state),node('p','Contact ReVitalized Academy to review your account status.'));status('Account signed in. Member access is '+context.access_state+'.');return;}
      presentAgreements(context.agreements||[],message);
      for(const enrollment of context.enrollments||[])el('enrollments').append(renderEnrollment(enrollment,context.full_access,packages));
      if(context.full_access===true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        profile.append(link,node('p','Update your answers or download your coaching plan.'));
        el('enrollments').append(profile);
      }
    }catch(error){if(currentEpoch!==epoch||serial!==loadRun)return;clearPrivate();status(error.message||'Unable to load your enrollment. Please try again.',true);}
  }
  el('login-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(el('sign-in'),async()=>{status('Signing in…');const r=await client.auth.signInWithPassword({email:el('email').value.trim().toLowerCase(),password:el('password').value});if(r.error)throw r.error;await load();});});
  el('create-account').addEventListener('click',()=>{
    if((!enrollment&&!invitation)||!el('login-form').reportValidity())return;
    if(el('password').value.length<10){status('Choose a password with at least 10 characters.',true);return;}
    action(el('create-account'),async()=>{
      const email=el('email').value.trim().toLowerCase(),run=epoch;
      const result=await client.functions.invoke('member-enrollment-signup',{
        body:{email,password:el('password').value,enroll:enrollment,invite:invitation}
      });
      if(run!==epoch)return;
      el('password').value='';
      if(result.error||!result.data?.ok)throw Error('Unable to send your confirmation email. Please try again in a minute.');
      el('signup-email').textContent=email;panel('signup-confirmation');
      status('Check your email to confirm your account.');el('signup-confirmation').focus();
    });
  });
  for(const id of ['back-to-sign-in','recovery-back','recovery-confirmation-back'])el(id).addEventListener('click',()=>{panel('auth-panel');status('Sign in with the email on your invitation.');});
  el('open-recovery').addEventListener('click',()=>{panel('recovery-panel');el('recovery-email').value=el('email').value;el('recovery-email').focus();});
  el('recovery-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(event.target.querySelector('button'),async()=>{const r=await client.functions.invoke('member-password-reset',{body:{email:el('recovery-email').value.trim().toLowerCase()}});if(r.error)throw Error('Unable to request a reset email. Please try again.');panel('recovery-confirmation');status('Reset request received. Check your email.');el('recovery-confirmation').focus();});});
  el('refresh').addEventListener('click',()=>action(el('refresh'),load));
  el('sign-out').addEventListener('click',async()=>{enrollment=null;invitation=null;identity=null;clearPrivate();try{const r=await client.auth.signOut();status(r.error?'Sign-out could not be completed. Please close this tab and retry.':'Signed out.',!!r.error);}catch{status('Sign-out could not be completed. Please close this tab and retry.',true);}});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){identity=null;enrollment=null;invitation=null;clearPrivate();status('Signed out.');}else if(session?.user?.id&&identity&&identity!==session.user.id){identity=null;clearPrivate();setTimeout(load,0);}});
  async function openAccount(){
    if(confirmation!==null){
      const token=confirmation;confirmation=null;
      status('Confirming your email…');
      try{
        const {data,error}=await client.auth.verifyOtp({token_hash:token,type:'signup'});
        if(error||!data.session||!data.user?.email_confirmed_at)throw Error();
      }catch{
        enrollment=null;invitation=null;clearPrivate();
        status('This confirmation link is invalid or expired. Sign in if you have already confirmed your email, or contact ReVitalized Academy for help.',true);
        return;
      }
    }
    await load();
  }
  openAccount();
})();
