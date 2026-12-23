/* Verified email + the existing secure enrollment claim; no new draft/token architecture. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const params=new URLSearchParams(location.hash.slice(1));let enrollment=params.get('enroll'),invitation=params.get('invite');
  if(enrollment||invitation)history.replaceState(null,'',location.pathname);
  if(!window.RVA_ENV){el('status').textContent='Account configuration unavailable. Please contact support.';return;}
  const client=window.supabase.createClient(window.RVA_ENV.supabaseUrl,window.RVA_ENV.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  // Keep the confirmation on the same approved preview that began signup.
  const env=window.RVA_ENV;
  // The family contract is installed on the synthetic TEST branch only.
  const familyTest=env.projectRef==='ferlxtisjxdvkjkgkqiy' &&
    ['local','staging'].includes(env.environment) && env.paymentMode==='synthetic';
  const title=document.querySelector('main h1'),originalTitle=title.textContent;
  const heading=el('agreements').previousElementSibling;
  function accountView(role){
    if(!familyTest)return;
    const minor=role==='minor',parent=role==='guardian';
    title.textContent=parent?'Family Hub':minor?'Member account':originalTitle;
    document.title=title.textContent+' | ReVitalized Academy';
    document.querySelector('main footer').hidden=minor;
    heading.hidden=minor;
    heading.textContent=parent?'Family documents':'Required Agreements';
  }
  const signupOrigin=env.environment==='staging' && env.fallbackOrigins?.includes(location.origin)
    ? location.origin : env.appOrigin;
  let epoch=0,identity=null,busy=false,loadRun=0;
  function status(text,error=false){el('status').textContent=text;el('status').className=error?'error':'';}
  function panel(id){for(const key of ['auth-panel','signup-confirmation','recovery-panel','recovery-confirmation','account-panel'])el(key).hidden=key!==id;}
  function clearPrivate(){epoch++;loadRun++;el('agreements').replaceChildren();el('enrollments').replaceChildren();el('account-email').textContent='';el('password').value='';accountView();panel('auth-panel');}
  async function rpc(name,args){const r=await client.rpc(name,args);if(r.error)throw r.error;return r.data;}
  async function action(button,work){if(busy)return;const run=epoch;busy=true;button.disabled=true;try{await work();}catch(error){if(run===epoch)status(error.message||'Unable to complete this action.',true);}finally{button.disabled=false;busy=false;}}
  function needsSignature(a){
    return ['sent','viewed'].includes(a.status)&&!a.already_signed&&
      ['primary_client','secondary_client'].includes(a.signer_role)&&
      Boolean(a.client_agreement_id&&a.content_hash&&a.content_text?.trim());
  }
  function renderAgreement(a,parentName){
    const state=a.status==='signed'?'Agreement Signed':a.status==='waived'?'Signature requirement waived':
      parentName?(a.already_signed?'You signed. Waiting for the other parent.':'Sent · Your signature is required'):
      a.accepted_signatures+' of '+a.required_client_signatures+' adult signatures recorded';
    const card=node('article');card.append(node('h3',a.name+' · '+a.template_version),node('p',state));
    const details=node('details'),summary=node('summary','Review Full Agreement'),copy=node('div',a.content_text);copy.className='agreement-copy';copy.tabIndex=0;details.append(summary,copy);card.append(details);
    if(parentName ? a.status==='sent' && a.already_signed===false && a.client_agreement_id &&
        /^[a-f0-9]{64}$/.test(a.content_hash) && a.content_text?.trim() : needsSignature(a)){
      details.open=true;
      summary.textContent='Review and Sign';
      const form=node('form'),label=node('label','Your full legal name'),name=node('input');name.required=true;name.minLength=2;name.maxLength=240;name.autocomplete='name';label.append(name);
      if(parentName){
        label.prepend(node('span','Verified parent · '+parentName));
        name.addEventListener('input',()=>name.setCustomValidity(''));
      }
      const acceptance=node('label'),check=node('input');check.type='checkbox';check.required=true;acceptance.className='acceptance';acceptance.append(check,document.createTextNode(parentName?
        'I am the named parent. I have reviewed this TEST document and accept its terms.':
        'I am an adult, have reviewed this agreement, accept its terms, and am signing for myself.'));
      const submit=node('button','Sign Agreement');submit.type='submit';form.append(label,acceptance,submit);
      form.addEventListener('submit',event=>{
        event.preventDefault();
        if(parentName)name.setCustomValidity(name.value.trim()===parentName?'':'Enter the verified parent name shown above.');
        if(!form.isConnected||!form.reportValidity())return;
        const run=epoch,user=identity;
        action(submit,async()=>{
          if(parentName){
            await rpc('sign_family_document',{
              p_client_agreement_id:a.client_agreement_id,p_expected_content_hash:a.content_hash,
              p_signer_name:name.value.trim(),p_accepted_terms:check.checked
            });
          }else await rpc('sign_client_agreement_atomic',{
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
      card.append(form);
    }
    return card;
  }
  function familyAccount({participant_name,billing}){
    const card=node('article');
    card.className='family-account';
    card.append(node('h3',participant_name),node('p',billing.plan));
    if(billing.signed_change)card.append(node('p','Signed plan change · '+billing.signed_change));
    const method=billing.payment_method;
    if(billing.payment_method_present && /^\d{4}$/.test(method?.last4)){
      card.append(node('p',method.brand+' ending in '+method.last4));
    }
    function amount(item){
      if(!/^[A-Z]{3}$/.test(item.currency)||!Number.isSafeInteger(item.amount_cents))return 'Amount unavailable';
      return item.currency+' '+(item.amount_cents/100).toFixed(2);
    }
    for(const row of [...billing.invoices,...billing.payments]){
      card.append(node('p',row.description+' · '+amount(row)+' · '+row.status));
    }
    for(const row of billing.payment_links){
      // Show what the parent can review. Never follow an external checkout from TEST.
      const review=node('details');
      review.append(node('summary',row.description),node('p',amount(row)+' · '+row.status+' · TEST only. No charge will be made.'));
      card.append(review);
    }
    return card;
  }
  function familyHub(hub,message){
    if(!hub?.guardian_name?.trim()||!hub.family_id)throw Error('Family Hub unavailable.');
    const accounts=el('enrollments'),docs=el('agreements');
    accountView('guardian');
    heading.before(accounts);
    accounts.replaceChildren(node('h2','Parent · '+hub.guardian_name));
    if(hub.personal_access===true){
      const link=node('a','Open Member Dashboard');link.href='/member/app/';accounts.append(link);
    }
    if(hub.children.length)accounts.append(node('p','Active children · '+hub.children.map(child=>child.name).join(', ')));
    if(hub.accounts.length){
      const payments=node('div');payments.className='family-payments';
      payments.append(...hub.accounts.map(familyAccount));
      accounts.append(node('h2','Plans and payments'),payments);
    }
    docs.replaceChildren(...hub.agreements.map(a=>renderAgreement(a,hub.guardian_name)));
    if(!hub.agreements.length)docs.append(node('p','No family documents are waiting for review.'));
    panel('account-panel');
    status(message);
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
    if(pending.length)list.querySelector('summary').focus();
    if(!agreements.length)list.append(node('p','No agreements are linked to this signed-in account. Check the address above and reopen your private invitation. If you used another account, sign out first.'));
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
  function enrollmentPrice(enrollment){
    const {currency,amount_cents,billing_choice,coverage_months}=enrollment;
    const price=currency+' '+(amount_cents/100).toFixed(2);
    const tier=window.RVAFoundationsPricing?.tier(enrollment);
    if(tier)return tier.label;
    if(billing_choice==='one_time'){
      const established=window.RVAFoundationsPricing?.isFoundations(enrollment)&&amount_cents===94800&&['CAD','USD'].includes(currency);
      if(established)return price+' for 12 months. One payment, no automatic renewal.';
      const coverage=coverage_months;
      return price+' pay in full'+(coverage>0?' for '+coverage+(coverage===1?' month':' months'):'');
    }
    if(billing_choice!=='monthly')return price;
    const months=Number(enrollment.billing_interval_months);
    if(Number.isSafeInteger(months)&&months>1)return price+' for '+months+' months';
    if(enrollment.program_code==='holistic-foundations'||window.RVAFoundationsPricing?.isFoundations(enrollment)){
      return price+' · See your agreement for billing terms.';
    }
    return price+' / month';
  }
  function checkoutTerms(enrollment){
    const tier=window.RVAFoundationsPricing?.tier(enrollment);
    const period=tier?.months>1?'every '+tier.name:tier?'monthly':'';
    return 'Your checkout link shows the first payment and billing terms'+(period?' ('+period+')':'')+'.';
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
    }else if(enrollment.amount_cents!=null && /^[A-Z]{3}$/.test(enrollment.currency||'')){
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
      card.append(node('h3','Payment Required'),
        node('p','Awaiting Payment. Use the private payment link from ReVitalized Academy, then refresh your status here.'));
      if(enrollment.billing_choice==='monthly')card.append(node('p',checkoutTerms(enrollment)));
    }
    return card;
  }
  async function load(message='Account status loaded.'){
    const serial=++loadRun,run=epoch;
    const {data,error}=await client.auth.getUser();if(serial!==loadRun||run!==epoch)return;
    if(error||!data.user){identity=null;clearPrivate();status('Sign in or create your own account to continue.');return;}
    const user=data.user;if(identity&&identity!==user.id)clearPrivate();identity=user.id;const currentEpoch=epoch;
    el('account-email').textContent=user.email||'';
    try{
      if(!user.email_confirmed_at){identity=null;clearPrivate();status('Verify your email to open your agreement.');return;}
      // Expired links must not hide agreements independently available to this account.
      try{
        if(enrollment)await rpc('claim_onboarding_enrollment',{p_token:enrollment});
        if(invitation)await rpc('redeem_secondary_signer_invitation',{p_token:invitation});
      }catch{
        message='This invitation is unavailable. Check the email on your invitation or contact ReVitalized Academy.';
      }
      enrollment=null;invitation=null;
      if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      if(familyTest){
        const role=await rpc('get_my_enrollment_role');
        if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
        if(role?.role==='guardian' && role.family_hub===true){
          const hub=await rpc('get_my_family_hub');
          if(currentEpoch===epoch && serial===loadRun && identity===user.id)familyHub(hub,message);
          return;
        }
        if(role?.role==='minor'){
          accountView('minor');
          el('agreements').replaceChildren();el('enrollments').replaceChildren();
          panel('account-panel');
          if(role.activated===true){
            status('Opening your dashboard…');
            return openMinorDashboard();
          }
          status('Member access is pending. Ask your parent or the Academy for help.');
          return;
        }
        if(role?.role!=='adult')throw Error('Unable to confirm account access. Please retry.');
        accountView('adult');
      }
      const context=await rpc('my_onboarding_context');if(currentEpoch!==epoch||serial!==loadRun||identity!==user.id)return;
      // Pending signatures always take priority, including a second agreement.
      // Access comes only from the refreshed, authenticated server response.
      const returnHome=context.full_access===true && context.enrollments?.some(e=>e.requirements_complete===true)
          && context.agreements?.some(a=>a.status==='signed' && a.already_signed===true)
          && !context.agreements.some(a=>['sent','viewed'].includes(a.status) && !a.already_signed);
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
      if(context.access_state==='invitation_required' && !context.agreements?.length){
        el('agreements').append(node('p','Open the private enrollment link sent to your verified address to link your agreements to this account.'));
        status('Enrollment invitation required.',true);
      }else if(Array.isArray(context.agreements))presentAgreements(context.agreements,message);
      else el('agreements').append(node('p','Unable to check agreements. Choose Refresh Status to try again.'));
      if(!context.enrollments?.length&&!context.agreements?.length){el('enrollments').append(node('h2','Open your enrollment invitation'),node('p','Reopen the original private invitation after verifying your email. If you need a new invitation, contact ReVitalized Academy.'));}
      for(const enrollment of context.enrollments||[])el('enrollments').append(renderEnrollment(enrollment,context.full_access,packages));
      if(context.full_access===true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        profile.append(link,node('p','Update your answers or download your coaching plan.'));
        el('enrollments').append(profile);
      }
      if(returnHome)location.replace('/member/app/');
    }catch(error){if(currentEpoch!==epoch||serial!==loadRun)return;clearPrivate();status(error.message||'Unable to load your enrollment. Reopen the original invitation.',true);}
  }
  function openMinorDashboard(){location.replace('/member/app/');}
  el('login-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(el('sign-in'),async()=>{status('Signing in…');const r=await client.auth.signInWithPassword({email:el('email').value.trim().toLowerCase(),password:el('password').value});if(r.error)throw r.error;await load();});});
  el('create-account').addEventListener('click',()=>{if(!el('login-form').reportValidity())return;if(el('password').value.length<10){status('Choose a password with at least 10 characters.',true);return;}action(el('create-account'),async()=>{const email=el('email').value.trim().toLowerCase(),run=epoch;const r=await client.auth.signUp({email,password:el('password').value,options:{emailRedirectTo:signupOrigin+'/member/onboarding/'}});if(r.error)throw r.error;if(run!==epoch)return;el('password').value='';if(r.data.session){await load();return;}el('signup-email').textContent=email;panel('signup-confirmation');status('Check your email to confirm your account.');el('signup-confirmation').focus();});});
  for(const id of ['back-to-sign-in','recovery-back','recovery-confirmation-back'])el(id).addEventListener('click',()=>{panel('auth-panel');status('Sign in with the email on your invitation.');});
  el('open-recovery').addEventListener('click',()=>{panel('recovery-panel');el('recovery-email').value=el('email').value;el('recovery-email').focus();});
  el('recovery-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(event.target.querySelector('button'),async()=>{const r=await client.functions.invoke('member-password-reset',{body:{email:el('recovery-email').value.trim().toLowerCase()}});if(r.error)throw Error('Unable to request a reset email. Please try again.');panel('recovery-confirmation');status('Reset request received. Check your email.');el('recovery-confirmation').focus();});});
  el('refresh').addEventListener('click',()=>action(el('refresh'),load));
  el('sign-out').addEventListener('click',async()=>{enrollment=null;invitation=null;identity=null;clearPrivate();try{const r=await client.auth.signOut();status(r.error?'Sign-out could not be completed. Please close this tab and retry.':'Signed out.',!!r.error);}catch{status('Sign-out could not be completed. Please close this tab and retry.',true);}});
  client.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'){identity=null;enrollment=null;invitation=null;clearPrivate();status('Signed out.');}else if(event==='SIGNED_IN'&&session?.user?.id&&!identity&&!busy){
    // Email confirmation can finish in another tab while this one holds the private claim.
    setTimeout(()=>{if(!identity&&!busy)load();},0);
  }else if(session?.user?.id&&identity&&identity!==session.user.id){identity=null;clearPrivate();setTimeout(load,0);}});
  // An assignment may have arrived while this tab was in the background.
  // Never replace a signer's in-progress form or a login/recovery screen.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible' && identity && !busy && !el('account-panel').hidden &&
       !el('agreements').querySelector('form'))load();
  });
  load();
})();
