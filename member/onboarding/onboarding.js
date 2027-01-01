/* Verified email + the existing secure enrollment claim; no new draft/token architecture. */
(() => {
  'use strict';
  const el=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
  const params=new URLSearchParams(location.hash.slice(1));let enrollment=params.get('enroll'),invitation=params.get('invite');
  let confirmation=params.get('confirm');
  if(enrollment||invitation||confirmation!==null)history.replaceState(null,'',location.pathname);
  if(!window.RVA_ENV){el('status').textContent='Account configuration unavailable. Please contact support.';return;}
  const client=window.supabase.createClient(window.RVA_ENV.supabaseUrl,window.RVA_ENV.supabaseKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
  // Keep the confirmation on the same approved preview that began signup.
  const env=window.RVA_ENV;
  const signupOrigin=env.environment==='staging' && env.fallbackOrigins?.includes(location.origin)
    ? location.origin : env.appOrigin;
  let epoch=0,identity=null,busy=false,loadRun=0;
  function status(text,error=false){el('status').textContent=text;el('status').className=error?'error':'';}
  function panel(id){for(const key of ['auth-panel','signup-confirmation','recovery-panel','recovery-confirmation','account-panel'])el(key).hidden=key!==id;}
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
    const details=node('details'),summary=node('summary','Review Full Agreement'),copy=node('div',a.content_text);copy.className='agreement-copy';copy.tabIndex=0;details.append(summary,copy);card.append(details);
    if(needsSignature(a)){
      details.open=true;
      summary.textContent='Review and Sign';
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
    if(retiredFoundations(enrollment))return 'Review your saved billing terms.';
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
  function retiredFoundations(row){
    return row.billing_choice==='monthly'&&row.amount_cents===8900&&
      (row.program_code==='holistic-foundations'||window.RVAFoundationsPricing?.isFoundations(row));
  }
  function checkoutTerms(enrollment){
    const tier=window.RVAFoundationsPricing?.tier(enrollment);
    const period=tier?.months>1?'every '+tier.name:tier?'monthly':'';
    return 'Your checkout link shows the first payment and billing terms'+(period?' ('+period+')':'')+'.';
  }
  // The signed-in server context selects the activation. Never construct a
  // checkout URL from a plan, an invitation, the query string or a price.
  function foundationsPayment(card,row){
    if(retiredFoundations(row)){
      card.append(node('p','Awaiting Payment. This offer is retired. Contact the Academy to review your saved terms before paying.'));
      return true;
    }
    if(location.hash.startsWith('#payment/')||row.program_code!=='holistic-foundations'||!['CAD','USD'].includes(row.currency)||
       !row.activation_id||row.billing_choice!=='monthly'||row.external_payment||
       row.payment_status!=='pending'||row.payment_satisfied!==false||
       row.catalog_only||row.complimentary_access||row.full_member_trial||
       row.payment_url||row.checkout_url||row.supersession||
       ['suspended','inactive'].includes(row.access_status)||
       ![9900,26700,47400,82800].includes(row.amount_cents))return false;
    if(el('agreements').querySelector('form')){
      card.append(node('p','Sign your agreement to continue to payment.'));
      return true;
    }
    const user=identity,version=epoch,serial=loadRun;
    const message=node('p','Checking your signed agreement and payment options…');
    message.setAttribute('role','status');
    card.append(message);
    const current=()=>message.isConnected&&identity===user&&version===epoch&&serial===loadRun;
    async function prepare(){
      const {data,error}=await client.auth.getSession();
      if(!current())return;
      if(error||!user||data?.session?.user?.id!==user||!data.session.access_token)throw Error();
      const response=await fetch('/api/payments/foundations-checkout',{
        method:'POST',redirect:'error',cache:'no-store',
        headers:{'Content-Type':'application/json',Authorization:'Bearer '+data.session.access_token},
        body:JSON.stringify({activation_id:row.activation_id})
      });
      if(!response.ok)throw Error();
      const result=await response.json();
      if(!current())return;
      if(result?.activation_id!==row.activation_id||result.currency!==row.currency||
         result.amount_cents!==row.amount_cents||(row.plan_code&&result.plan_code!==row.plan_code)||
         typeof result.path!=='string'||!/^\/pay\/[A-Za-z0-9_-]{43}$/.test(result.path))throw Error();
      const pay=node('a','Continue to secure payment');
      pay.className='pay-now';pay.href=result.path;pay.referrerPolicy='no-referrer';
      message.textContent='Review the payment schedule and confirm your payment on the next page.';
      message.after(pay);
    }
    prepare().catch(()=>{
      if(current())message.textContent='Checkout is unavailable. Check your agreement and refresh your status. If you already have a payment link, use that link.';
    });
    return true;
  }
  // The locked member page handles private invitations separately. Only an
  // explicit, token-free Foundations entry opens normal email signup.
  if(location.pathname==='/member/onboarding/'&&location.hash==='#payment'&&!enrollment&&!invitation){
    const create=node('button','Create My Foundations Account');
    create.type='button';
    create.id='foundations-create';
    el('create-account').hidden=true;
    el('sign-in').after(create);
    create.addEventListener('click',()=>{
      if(!el('login-form').reportValidity())return;
      const email=el('email').value.trim().toLowerCase(),password=el('password').value,run=epoch;
      if(password.length<10){status('Choose a password with at least 10 characters.',true);return;}
      action(create,async()=>{
        status('Requesting confirmation…');
        const settings=window.RVA_ENV;
        const origin=settings.environment==='staging'&&settings.fallbackOrigins?.includes(location.origin)
          ? location.origin:settings.appOrigin;
        try{
          if(!origin)throw Error();
          const {data,error}=await client.auth.signUp({email,password,options:{emailRedirectTo:origin+'/member/onboarding/'}});
          if(run!==epoch)return;
          el('password').value='';
          if(error)throw error;
          if(data.session){await load();return;}
          el('signup-email').textContent=email;
          panel('signup-confirmation');
          status('Check your email to confirm your account.');
          el('signup-confirmation').focus();
        }catch{
          if(run===epoch)status('Unable to request signup. Try signing in, reset your password, or contact the Academy.',true);
        }
      });
    });
  }

  function offerFoundations(context,user){
    if(location.pathname!=='/member/onboarding/'||context.access_state!=='signer_only'||
      context.full_access!==false||!Array.isArray(context.enrollments)||context.enrollments.length||
      !Array.isArray(context.agreements)||context.agreements.length)return;
    const card=node('article'),form=node('form'),feedback=node('p');
    const field=(text,id,tag='input')=>{
      const label=node('label',text),control=node(tag);
      control.id='foundations-'+id;control.required=true;
      label.append(control);form.append(label);
      return control;
    };
    const option=(select,value,text)=>{
      const row=node('option',text);row.value=value;select.append(row);
    };
    const name=field('Your full legal name','name');
    name.minLength=2;name.maxLength=150;name.autocomplete='name';
    const country=field('Billing country and currency','country','select');
    option(country,'','Choose a country');
    option(country,'CA','Canada · CAD');
    option(country,'US','United States · USD');
    const region=field('State or province (two-letter code)','region');
    region.maxLength=2;region.pattern='[A-Za-z]{2}';region.placeholder='ON or NY';
    const tier=field('Holistic Foundations billing schedule','plan','select');
    option(tier,'','Choose your plan');
    option(tier,'holistic_foundations_monthly_99','$99 monthly · 3-month minimum');
    option(tier,'holistic_foundations_3_month','$267 every 3 months');
    option(tier,'holistic_foundations_6_month','$474 every 6 months');
    option(tier,'holistic_foundations_annual','$828 every 12 months');
    // This tab can suggest a schedule. The server resolves the accepted
    // price, legal terms, identity and enrollment from authenticated records.
    try{
      const lead=JSON.parse(sessionStorage.getItem('ra_enrollment_context_v2'));
      if(lead?.selected_plan_code==='holistic-foundations'&&lead.enrollment_for==='self'&&
        Number(lead.age)>=18&&user.email&&lead.email?.trim().toLowerCase()===user.email.toLowerCase()&&
        [...tier.options].some(o=>o.value===lead.holistic_billing_tier))tier.value=lead.holistic_billing_tier;
    }catch{}
    const adult=field('I am an adult enrolling for myself.','adult');
    adult.type='checkbox';adult.parentElement.className='acceptance';
    const submit=node('button','Review my agreement');submit.type='submit';
    feedback.setAttribute('role','alert');
    form.id='foundations-signup';
    form.append(node('p','Prices are the same in CAD and USD. Check your selection before continuing. You will review and sign the agreement before payment.'),submit,feedback);
    card.append(node('h2','Start Holistic Foundations'),form);
    el('enrollments').replaceChildren();
    el('agreements').replaceChildren(card,node('p','If you already received an invitation, open the private link in your email to review that agreement.'));
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!form.isConnected||!form.reportValidity())return;
      if(country.value==='CA'&&region.value.toUpperCase()==='QC'){
        feedback.textContent='Please contact the Academy to review enrollment in Québec.';return;
      }
      const run=epoch,current=()=>form.isConnected&&run===epoch&&identity===user.id;
      const request={p_plan_code:tier.value,p_country:country.value,p_region:region.value.toUpperCase(),
        p_client_name:name.value.trim(),p_adult:adult.checked};
      action(submit,async()=>{
        feedback.textContent='Checking your enrollment…';
        try{
          const {data,error}=await client.auth.getSession();
          if(!current())return;
          if(error||data?.session?.user?.id!==user.id)throw Error();
          await rpc('start_my_foundations',request);
          if(current())await load();
        }catch{
          if(current())feedback.textContent='Unable to start this enrollment. Check your details or refresh your status. If the offer is unavailable, contact the Academy.';
        }
      });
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
      if(foundationsPayment(card,enrollment))return card;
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
      offerFoundations(context,user);
      if(context.full_access===true){
        const profile=node('article'),link=node('a','Complete your profile');
        link.href='/member/intake/';
        profile.append(link,node('p','Update your answers or download your coaching plan.'));
        el('enrollments').append(profile);
      }
      if(returnHome)location.replace('/member/app/');
    }catch(error){if(currentEpoch!==epoch||serial!==loadRun)return;clearPrivate();status(error.message||'Unable to load your enrollment. Reopen the original invitation.',true);}
  }
  const unavailable='Account setup could not be completed. Open the newest agreement email. If you already have an account, sign in or choose Forgot Your Password. Otherwise wait a minute and try again.';
  function invitationProblem(data){
    if(data?.state==='superseded')return 'This link was replaced. Open the newest agreement email and choose Create My Account there if you still need an account. No account was created from this link.';
    return data?.state==='wrong_email' && data.recipient
      ? 'This agreement was sent to '+data.recipient+'. Use that email address to continue.' : '';
  }
  function requireConfirmation({data,error}){
    if(error || !['sent','requested'].includes(data?.state))throw Error(invitationProblem(data)||unavailable);
  }
  async function checkInvitation(email){
    if(!enrollment)return '';
    try{
      const {data}=await client.functions.invoke('member-enrollment-signup',{body:{email,enroll:enrollment,checkOnly:true}});
      return invitationProblem(data);
    }catch{return '';}
  }
  el('login-form').addEventListener('submit',event=>{
    event.preventDefault();
    if(!event.target.reportValidity())return;
    action(el('sign-in'),async()=>{
      status('Signing in…');
      const email=el('email').value.trim().toLowerCase(),password=el('password').value;
      const problem=await checkInvitation(email);
      if(problem)throw Error(problem);
      const r=await client.auth.signInWithPassword({email,password});
      if(r.error?.code==='email_not_confirmed')throw Error('Open your confirmation email to verify your account and review your agreement.');
      if(r.error?.code==='invalid_credentials' && (enrollment||invitation))
        throw Error('Unable to sign in. Check your password. For a new account, use the newest agreement email, choose Create My Account and follow the confirmation email.');
      if(r.error)throw r.error;
      await load();
    });
  });
  el('create-account').addEventListener('click',()=>{
    if(!el('login-form').reportValidity())return;
    if(el('password').value.length<10){status('Choose a password with at least 10 characters.',true);return;}
    action(el('create-account'),async()=>{
      const email=el('email').value.trim().toLowerCase(),run=epoch,password=el('password').value;
      status('Requesting confirmation…');
      if(enrollment||invitation){
        const result=await client.functions.invoke('member-enrollment-signup',{
          body:{email,password,enroll:enrollment,invite:invitation}
        });
        if(run!==epoch)return;
        el('password').value='';
        requireConfirmation(result);
      }else{
        const r=await client.auth.signUp({email,password,options:{emailRedirectTo:signupOrigin+'/member/onboarding/'}});
        if(r.error)throw r.error;
        if(run!==epoch)return;
        el('password').value='';
        if(r.data.session){await load();return;}
      }
      el('signup-email').textContent=email;panel('signup-confirmation');
      status('Check your email to confirm your account.');el('signup-confirmation').focus();
    });
  });
  for(const id of ['back-to-sign-in','recovery-back','recovery-confirmation-back'])el(id).addEventListener('click',()=>{panel('auth-panel');status('Sign in with the email on your invitation.');});
  el('open-recovery').addEventListener('click',()=>{panel('recovery-panel');el('recovery-email').value=el('email').value;el('recovery-email').focus();});
  el('recovery-form').addEventListener('submit',event=>{event.preventDefault();if(!event.target.reportValidity())return;action(event.target.querySelector('button'),async()=>{const r=await client.functions.invoke('member-password-reset',{body:{email:el('recovery-email').value.trim().toLowerCase()}});if(r.error)throw Error('Unable to request a reset email. Please try again.');panel('recovery-confirmation');status('Reset request received. Check your email.');el('recovery-confirmation').focus();});});
  el('refresh').addEventListener('click',()=>action(el('refresh'),load));
  el('sign-out').addEventListener('click',async()=>{enrollment=null;invitation=null;identity=null;clearPrivate();try{const r=await client.auth.signOut();status(r.error?'Sign-out could not be completed. Please close this tab and retry.':'Signed out.',!!r.error);}catch{status('Sign-out could not be completed. Please close this tab and retry.',true);}});
  let opening=confirmation!==null;
  client.auth.onAuthStateChange((event,session)=>{if(opening)return;if(event==='SIGNED_OUT'){identity=null;enrollment=null;invitation=null;clearPrivate();status('Signed out.');}else if(event==='SIGNED_IN'&&session?.user?.id&&!identity&&!busy){
    // Email confirmation can finish in another tab while this one holds the private claim.
    setTimeout(()=>{if(!identity&&!busy)load();},0);
  }else if(session?.user?.id&&identity&&identity!==session.user.id){identity=null;clearPrivate();setTimeout(load,0);}});
  // An assignment may have arrived while this tab was in the background.
  // Never replace a signer's in-progress form or a login/recovery screen.
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible' && identity && !busy && !el('account-panel').hidden &&
       !el('agreements').querySelector('form'))load();
  });
  async function openAccount(){
    if(confirmation!==null){
      const token=confirmation;confirmation=null;
      status('Confirming your email…');
      try{
        const {data,error}=await client.auth.verifyOtp({token_hash:token,type:'signup'});
        if(error||!data.session||!data.user?.email_confirmed_at)throw Error();
      }catch{
        clearPrivate();
        status('This confirmation link is invalid or expired. Use your newest email or sign in if already confirmed.',true);
        return;
      }
    }
    await load();
  }
  openAccount().finally(()=>{opening=false;});
})();
