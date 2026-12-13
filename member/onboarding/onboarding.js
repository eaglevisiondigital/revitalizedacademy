/* Verified email + the existing secure enrollment claim; no new draft/token architecture. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const params=new URLSearchParams(location.hash.slice(1));let enrollment=params.get('enroll'),invitation=params.get('invite');
  if(enrollment||invitation)history.replaceState(null,'',location.pathname);
  if(!window.RVA_ENV){el('status').textContent='Account configuration unavailable. Please contact support.';return;}
  const client=window.supabase.createClient(window.RVA_ENV.supabaseUrl,window.RVA_ENV.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  let epoch=0,identity=null,busy=false,loadRun=0;
  function status(text,error=false){el('status').textContent=text;el('status').className=error?'error':'';}
  function panel(id){for(const key of ['auth-panel','signup-confirmation','recovery-panel','recovery-confirmation','account-panel'])el(key).hidden=key!==id;}
  function clearPrivate(){epoch++;loadRun++;el('agreements').replaceChildren();el('enrollments').replaceChildren();el('account-email').textContent='';el('password').value='';panel('auth-panel');}
  async function rpc(name,args){const r=await client.rpc(name,args);if(r.error)throw r.error;return r.data;}
  async function action(button,work){if(busy)return;const run=epoch;busy=true;button.disabled=true;try{await work();}catch(error){if(run===epoch)status(error.message||'Unable to complete this action.',true);}finally{button.disabled=false;busy=false;}}
  function needsSignature(a){
    // Trial and complimentary offers can be assigned in the portal without an email.
    const portalOffer=a.status==='not_sent'&&a.portal_offer===true&&a.signer_role==='primary_client';
    return (portalOffer||['sent','viewed'].includes(a.status))&&!a.already_signed&&
      ['primary_client','secondary_client'].includes(a.signer_role)&&
      Boolean(a.client_agreement_id&&a.content_hash&&a.content_text?.trim());
  }
  function renderAgreement(a){
    const card=node('article');card.append(node('h3',a.name+' · '+a.template_version),node('p',a.status==='signed'?'Agreement Signed':a.status==='waived'?'Signature requirement waived':a.accepted_signatures+' of '+a.required_client_signatures+' adult signatures recorded'));
    const details=node('details'),summary=node('summary','Review Full Agreement'),copy=node('div',a.content_text);copy.className='agreement-copy';copy.tabIndex=0;details.append(summary,copy);card.append(details);
    if(needsSignature(a)){
      details.open=true;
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
      card.append(form);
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
    if(pending.length)list.querySelector('summary').focus();
    if(!agreements.length)list.append(node('p','No issued agreements are available. Reopen your original invitation or contact ReVitalized Academy.'));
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
    const linked=plan.supersession===true&&location.hash.startsWith('#payment');
    const online=plan.supersession===true?(plan.gateway_paid_cents??0):0;
    if(plan.supersession===true){
      const {due_today_cents:due,balance_cents:balance}=plan;
      if(![due,balance,online].every(Number.isSafeInteger)||due<0||due>balance||online<0||online>paid||balance!==total-paid){
        card.append(node('p','Contact ReVitalized Academy to confirm the amount due.'));
        return;
      }
      card.append(dueHeading(plan.currency,due,linked),node('p','Remaining balance · '+money(balance)+'.'));
    }
    const received=online>0?money(paid-online)+' received externally and '+money(online)+' paid online.':money(paid)+' paid externally.';
    card.append(node('h3',paid===total?(online>0?'Paid in full':'Paid in full externally'):depositMet?'Deposit paid externally':'Deposit in progress'),
      node('p',received+' Total '+money(total)+'.'),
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
      details.open=linked;
      details.append(node('summary',title+' · '+rows.length+' × '+range+' '+cadence+' starting '+rows[0].due_date),list);
      for(const row of rows)list.append(node('li',row.due_date+' · '+money(row.amount_cents)));
      card.append(details);
    }
    schedule('Deposit schedule',plan.deposit_schedule,plan.deposit_frequency);
    schedule('Balance schedule',plan.schedule,plan.frequency);
  }
  function dueHeading(currency,amount,linked){
    const display=new Intl.NumberFormat('en-CA',{style:'currency',currency,currencyDisplay:'narrowSymbol'});
    const heading=node('h3','Due today · '+currency+' '+display.format(amount/100));
    heading.dataset.externalDue='';
    if(linked){
      heading.tabIndex=-1;
      queueMicrotask(()=>{
        if(heading.isConnected&&!el('agreements').querySelector('form'))heading.focus();
      });
    }
    return heading;
  }
  // Issued links are references, never a source of payment status or amount.
  // Leave the normal agreement form usable while the statement is checked.
  function showEnrollments(context,serial,render){
    const hash=location.hash,list=el('enrollments'),rows=context.enrollments||[];
    if(hash==='#payment'||!hash.startsWith('#payment')){
      for(const row of rows)list.append(render(row));
      return;
    }
    const pending=node('p','Checking your payment link…');
    pending.setAttribute('role','status');
    list.append(pending);
    const current=()=>serial===loadRun&&hash===location.hash&&pending.isConnected;
    function unavailable(){
      if(!current())return;
      pending.dataset.paymentLinkWarning='';
      pending.textContent='This payment link is unavailable for this account or has expired. Ask ReVitalized Academy for a new link. ';
      const back=node('a','View your account');
      back.href='/member/';
      pending.append(back);
    }
    const match=/^#payment\/([a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})$/i.exec(hash);
    if(!match)return unavailable();
    rpc('my_enrollment_payment_link',{p_link_id:match[1]}).then(statement=>{
      if(!current())return;
      if(statement?.kind!=='statement'||statement.amount_cents!==0||typeof statement.activation_id!=='string'||!statement.activation_id||
         !['CAD','USD','GBP'].includes(statement.currency)||typeof statement.expires_at!=='string'||
         !(Date.parse(statement.expires_at)>Date.now()))return unavailable();
      const eligible=rows.filter(row=>row.activation_id===statement.activation_id);
      if(eligible.length!==1)return unavailable();
      const [row]=eligible,plan=row.external_payment;
      const waived=!plan&&row.payment_status==='waived'&&row.amount_cents===0&&statement.currency==='CAD'&&
        (row.currency==='CAD'||(row.currency==null&&row.payment_satisfied===true));
      if(!waived&&(row.currency!==statement.currency||plan?.supersession!==true||
          plan.currency!==statement.currency||plan.due_today_cents!==statement.amount_cents))return unavailable();
      // The locked release has dedicated trial and complimentary views. The
      // generic billing view would ask for payment on some verified waivers.
      const offerView=typeof renderFullMemberTrial==='function'&&
        (row.full_member_trial===true||(row.complimentary_access===true&&row.currency==='CAD'));
      let card;
      if(waived&&!offerView&&row.payment_satisfied!==true){
        card=node('article');
        card.append(node('h2',row.program_name),node('p','Payment is waived. Review your agreement status to continue.'));
      }else card=render(row);
      if(waived)card.querySelector('h2').after(dueHeading(statement.currency,statement.amount_cents,true));
      if(!card.querySelector('[data-external-due]'))return unavailable();
      card.dataset.paymentStatement='';
      pending.replaceWith(card);
    }).catch(unavailable);
  }
  window.addEventListener('hashchange',event=>{
    if(!identity||![event.oldURL,event.newURL].some(url=>new URL(url).hash.startsWith('#payment')))return;
    el('enrollments').replaceChildren();
    load();
  });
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
        node('p','Review the agreement status to complete enrollment.'));
    }else{
      card.append(node('h3','Payment Required'),
        node('p','Awaiting Payment. Use the private payment link from ReVitalized Academy, then refresh your status here.'));
      if(enrollment.billing_choice==='monthly')card.append(node('p','Your checkout link shows the first payment and monthly billing terms.'));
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
      if((enrollment||invitation)&&!user.email_confirmed_at){panel('auth-panel');status('Verify your email, then reopen the original invitation.');return;}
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
      if(!context.enrollments?.length&&!context.agreements?.length){el('enrollments').append(node('h2','Open your enrollment invitation'),node('p','Reopen the original private invitation after verifying your email. If you need a new invitation, contact ReVitalized Academy.'));}
      showEnrollments(context,serial,enrollment=>renderEnrollment(enrollment,context.full_access,packages));
      if(context.full_access===true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        profile.append(link,node('p','Update your answers or download your coaching plan.'));
        el('enrollments').append(profile);
      }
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
