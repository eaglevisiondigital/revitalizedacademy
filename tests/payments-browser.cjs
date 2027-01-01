// Exact-built isolated browser fixtures; no provider or hosted database requests.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),{chromium}=require(process.env.RVA_PLAYWRIGHT_PATH||'playwright');
const root=path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT||'production-dist'),read=f=>fs.readFileSync(path.join(root,f),'utf8');
(async()=>{const browser=await chromium.launch({headless:true,...(process.env.RVA_CHROMIUM_EXECUTABLE?{executablePath:process.env.RVA_CHROMIUM_EXECUTABLE}:{})});let checks=0;const errors=[];try{const context=await browser.newContext();await context.route('**/*',r=>r.abort());const page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
 const disclosure='Registration is confirmed once payment is successfully processed. Because seating is limited, webinar registration payments are non-refundable unless ReVitalized Academy cancels the event. If you are unable to attend, contact ReVitalized Academy before the event regarding available options.';const summary={description:'ReVitalized Coaching Program',payer_name:'Local Client',product:'coaching',currency:'CAD',merchant_route:'CA_NMI',plan:'installments',status:'pending',contract_total_cents:400000,paid_cents:100000,scheduled_cents:300000,next_due_at:'2027-01-01T00:00:00Z',recurring_state:'not_started',schedule:Array.from({length:4},(_,i)=>({number:i+1,amount_cents:100000,due_at:'2027-01-01T00:00:00Z',status:i?'pending':'paid'})),event_date_label:'October 17, 2026',checkout_disclosure:disclosure,terms_url:'https://example.invalid/terms',refund_url:null};
 for(const size of [{width:1440,height:1000},{width:768,height:1024},{width:390,height:844}]){
  await page.setViewportSize(size);await page.setContent(read('pay/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''));await page.addStyleTag({content:read('pay/payment.css')});
  await page.evaluate(summary=>{window.RVA_PUBLIC_CONFIG={supabaseUrl:'https://example.invalid',supabaseKey:'local'};window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})};window.fetch=async()=>({ok:true,json:async()=>summary});history.replaceState(null,'','/pay/'+'a'.repeat(43));},summary).catch(async()=>{
   // about:blank cannot rewrite origin; create a local fixture URL without any network.
   await context.route('https://fixture.invalid/**',r=>r.fulfill({status:200,body:read('pay/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''),contentType:'text/html'}));await page.goto('https://fixture.invalid/pay/'+'a'.repeat(43));await page.addStyleTag({content:read('pay/payment.css')});await page.evaluate(summary=>{window.RVA_PUBLIC_CONFIG={supabaseUrl:'https://example.invalid',supabaseKey:'local'};window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})};window.fetch=async()=>({ok:true,json:async()=>summary});},summary);
  });
  await page.addScriptTag({content:read('pay/payment.js')});await page.waitForFunction(()=>!document.getElementById('payment-details').hidden);assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;assert((await page.locator('#payment-totals').textContent()).includes('$4000.00 CAD'));checks++;assert.equal(await page.locator('#payment-schedule li').count(),4);checks++;assert.equal(await page.locator('#payment-date').textContent(),'October 17, 2026');checks++;assert.equal(await page.locator('#payment-disclosure').textContent(),disclosure);checks++;
  await page.locator('#payment-begin').click();assert((await page.locator('#payment-status').textContent()).includes('authorize'));checks++;
 }
 const paymentLinkToken='b'.repeat(43);
 await page.goto('https://fixture.invalid/pay/'+paymentLinkToken);
 await page.addStyleTag({content:read('pay/payment.css')});
 await page.evaluate(({summary})=>{
  const invoice={...summary,product:'custom',currency:'USD',merchant_route:'US_NMI',payer_name:'Invoice Payer',description:'Sandbox invoice',plan:'one_time',paid_cents:0,scheduled_cents:12500,contract_total_cents:12500,schedule:[{number:1,amount_cents:12500,due_at:'2026-01-01T00:00:00Z',status:'pending'}]};
  window.paymentCalls=[];
  window.fetch=async (url,opts)=>{
   const action=url.split('/').at(-1);
   window.paymentCalls.push([action,JSON.parse(opts.body)]);
   const result=action==='begin'?{gateway:'nmi',mode:'sandbox',tokenizationKey:'browser-fixture'}:action==='complete'?
    {...invoice,paid_cents:12500,scheduled_cents:0,status:'paid',payment_outcome:'succeeded',schedule:[{...invoice.schedule[0],status:'paid'}]}:invoice;
   return {ok:true,json:async()=>result};
  };
  window.RVANmiCard={mount:async (area,form,options)=>{
   if(form.gateway!=='nmi')throw new Error('Wrong secure card widget');
   const button=document.createElement('button');button.textContent=options.buttonLabel;
   button.onclick=()=>options.onToken('hosted-token-fixture');area.append(button);return ()=>button.remove();
  }};
 },{summary});
 await page.addScriptTag({content:read('pay/payment.js')});
 await page.waitForFunction(()=>!document.getElementById('payment-details').hidden);
 assert.match(await page.locator('#payment-totals').textContent(),/\$125\.00 USD/);checks++;
 await page.locator('#consent').check();await page.locator('#payment-begin').click();
 await page.getByRole('button',{name:'Pay now',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('payment-status').textContent.includes('Payment received'));
 assert.deepEqual(await page.evaluate(()=>window.paymentCalls),[
  ['summary',{token:paymentLinkToken}],['begin',{token:paymentLinkToken,consent:true}],
  ['complete',{token:paymentLinkToken,payment_token:'hosted-token-fixture',consent:true}],
 ]);checks++;
 assert.equal(await page.locator('#payment-card-entry').isHidden(),true);checks++;
 assert.equal(await page.locator('#payment-enrollment-return').isHidden(),true);checks++;
 await page.evaluate(summary=>{
  window.fetch=async()=>({ok:true,json:async()=>({...summary,product:'program_plan',status:'paid'})});
 },summary);
 await page.locator('#payment-refresh').click();
 const enrollmentReturn=page.getByRole('link',{name:'Return to Enrollment'});
 await enrollmentReturn.waitFor();
 assert.equal(await enrollmentReturn.getAttribute('href'),'/member/onboarding/');checks++;

 // Local browser only. Exercise the exact signed terms required by the
 // production UI. Keep the separate sandbox-only prepayment election below.
 const offers=[
  {suffix:'monthly_99',amount:9900,months:1,minimum:29700},
  {suffix:'3_month',amount:26700,months:3,minimum:26700},
  {suffix:'6_month',amount:47400,months:6,minimum:47400},
  {suffix:'annual',amount:82800,months:12,minimum:82800},
 ];
 const currencies=['CAD','USD'];
 const completed=[];
 const cases=[
  ...currencies.flatMap(currency=>offers.map(offer=>({...offer,currency,live:true}))),
  ...['monthly','prepaid'].map(option=>({...offers[0],currency:'CAD',option})),
  {...offers[0],currency:'USD'},
  ...currencies.map(currency=>({currency,suffix:'3_month',amount:8900,months:1,minimum:26700,live:true,retired:true})),
 ];
 for(const [index,fixture] of cases.entries()){
  const {currency,option,live,retired,amount,months,minimum,suffix}=fixture;
  const token=String.fromCharCode(99+index).repeat(43);
  const initialAmount=option==='prepaid'?minimum:amount;
  const price='$'+(amount/100).toFixed(2)+' '+currency;
  const frequency=months===1?'each month':'every '+months+' months';
  const session='Bearer verified-synthetic-member';
  await page.goto('https://fixture.invalid/pay/'+token);
  await page.addStyleTag({content:read('pay/payment.css')});
  await page.evaluate(({fixture,initialAmount,summary})=>{
   const {currency,option,live,amount,months,minimum,suffix}=fixture;
   const market=currency==='CAD'?'CA':'US';
   const first={number:1,amount_cents:amount,due_at:'2024-01-01T00:00:00Z',status:'pending'};
   const second={...first,number:2,due_at:new Date(Date.UTC(2024,option==='prepaid'?3:months,1)).toISOString()};
   window.paymentSummary={...summary,product:'program_plan',plan:'monthly',contract_total_cents:null,
    currency,market_code:market,merchant_route:market+'_NMI',paid_cents:0,provider_mode:live?'live':'sandbox',
    plan_code:'holistic_foundations_'+suffix,billing_interval_months:months,
    minimum_commitment_months:Math.max(3,months),minimum_contract_amount_cents:minimum,monthly_amount_cents:amount,
    post_commitment_behavior:'continues_month_to_month',scheduled_cents:amount,schedule:[first],next_due_at:first.due_at,
    description:'Holistic Foundations',event_date_label:null,checkout_disclosure:null,terms_url:null};
   if(option)Object.assign(window.paymentSummary,{
    enrollment_payment_option:'monthly',enrollment_payment_option_locked:false,
    enrollment_payment_options:{monthly:{initial_amount_cents:amount,prepaid_months:1},prepaid:{initial_amount_cents:minimum,prepaid_months:3}},
   });
   window.RVA_PUBLIC_CONFIG={environment:live?'production':'staging',supabaseUrl:'https://example.invalid',supabaseKey:'local'};
   window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'verified-synthetic-member'}}})}})};
   window.paymentCalls=[];
   window.fetch=async(url,options)=>{
    const action=url.split('/').at(-1);
    const body=JSON.parse(options.body);
    window.paymentCalls.push([action,body,options.headers.Authorization]);
    if(action==='begin')return {ok:true,json:async()=>({gateway:'nmi',mode:window.paymentSummary.provider_mode,tokenizationKey:'browser-fixture',
     ...(body.enrollment_payment_option?{enrollment_payment_option:option,initial_amount_cents:window.badQuote?1:initialAmount}:{})})};
    if(action==='complete'){
     window.paymentSummary={...window.paymentSummary,recurring_state:'active',paid_cents:initialAmount,
      next_due_at:second.due_at,schedule:[{...first,amount_cents:initialAmount,status:'paid'},second],
      ...(option?{enrollment_payment_option:option,enrollment_payment_option_locked:true}:{})};
    }
    if(action==='cancel-recurring'){
     window.paymentSummary={...window.paymentSummary,recurring_state:'cancelled',next_due_at:null,scheduled_cents:0,schedule:[{...first,status:'paid'}]};
     return {ok:true,json:async()=>({recurring_state:'cancelled',in_flight:currency==='CAD'})};
    }
    return {ok:true,json:async()=>window.paymentSummary};
   };
   window.RVANmiCard={mount:async(area,configuration,options)=>{
    if(configuration.gateway!=='nmi')throw Error('Wrong secure card widget');
    const button=document.createElement('button');
    button.textContent=options.buttonLabel;
    button.onclick=()=>options.onToken('hosted-monthly-token');
    window.sendDelayedCardToken=()=>options.onToken('stale-token');
    area.append(button);
    return ()=>button.remove();
   }};
   window.confirm=message=>{window.confirmMessage=message;return true;};
  },{fixture,initialAmount,summary});
  await page.addScriptTag({content:read('js/foundations-pricing.js')});
  await page.addScriptTag({content:read('pay/payment.js')});
  await page.waitForFunction(()=>!document.getElementById('payment-details').hidden);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
  const enrollmentOptions=page.getByRole('group',{name:'Choose how to pay'});
  if(retired){
   assert.match(await page.locator('#payment-recurring').textContent(),/offer is retired/);checks++;
   assert.equal(await page.locator('#payment-schedule li').count(),0);checks++;
   for(const id of ['payment-begin','payment-consent','payment-recurring-consent','payment-enrollment-options','payment-card-entry']){
    assert.equal(await page.locator('#'+id).isHidden(),true);checks++;
   }
   assert.doesNotMatch(await page.locator('#payment-totals').textContent(),/89\.00/);checks++;
   // A settled installment remains visible and the payer can stop renewals.
   await page.evaluate(()=>{
    const first=window.paymentSummary.schedule[0];
    Object.assign(window.paymentSummary,{paid_cents:first.amount_cents,recurring_state:'active',
     schedule:[{...first,status:'paid'},{...first,number:2,status:'pending'}]});
   });
   await page.locator('#payment-refresh').click();
   await page.getByRole('button',{name:'Stop Automatic Payments'}).waitFor();
   assert.equal(await page.locator('#payment-schedule li').count(),1);checks++;
   assert.ok((await page.locator('#payment-schedule li').textContent()).startsWith(price));checks++;
   assert.equal(await page.locator('#payment-begin').isHidden(),true);checks++;
   await page.getByRole('button',{name:'Stop Automatic Payments'}).click();
   await page.waitForFunction(()=>document.getElementById('payment-status').textContent.startsWith('Automatic payments stopped.'));
   assert.deepEqual(await page.evaluate(()=>window.paymentCalls.map(c=>c[0])),['summary','summary','cancel-recurring','refresh']);checks++;
   continue;
  }
  const totals=await page.locator('#payment-totals').textContent();
  assert.ok(totals.includes('Due Now'+price));checks++;
  assert.ok(totals.includes(currency+' '+(amount/100).toFixed(2)+(months===1?'/month · 3-month minimum':' for '+months+' months')));checks++;
  const terms=await page.locator('#payment-enrollment-terms').textContent();
  if(months===1){
   assert.ok(terms.includes('3 monthly payments totaling $297.00 '+currency));checks++;
   assert.match(terms,/continues monthly without a new minimum commitment/);checks++;
  }else{
   assert.ok(terms.includes(price+' payment covers '+months+' months'));checks++;
   assert.doesNotMatch(terms,/continues monthly/);checks++;
  }
  assert.equal(await page.getByRole('link',{name:/signed agreement for cancellation/}).getAttribute('href'),'/member/#agreements');checks++;
  const recurring=await page.locator('#payment-recurring-consent').textContent();
  assert.ok(recurring.includes('store my payment method')&&recurring.includes(price+' '+frequency));checks++;
  assert.equal(await page.locator('#payment-update-card').count(),0);checks++;
  if(option){
   await enrollmentOptions.waitFor();
   assert.equal(await enrollmentOptions.getByRole('radio',{name:/Pay the first installment of/}).isChecked(),true);checks++;
  }else{assert.equal(await enrollmentOptions.isHidden(),true);checks++;}
  await page.evaluate(()=>{
   window.immediateSummary=window.paymentSummary;
   window.paymentSummary={...window.paymentSummary,schedule:[{...window.paymentSummary.schedule[0],due_at:'2099-01-01T00:00:00Z'}]};
  });
  await page.locator('#payment-refresh').click();
  await page.locator('#payment-begin').waitFor({state:'hidden'});
  assert.equal(await page.locator('#payment-recurring-consent').isHidden(),true);checks++;
  await page.evaluate(()=>{window.paymentSummary=window.immediateSummary;window.paymentCalls=[];});
  await page.locator('#payment-refresh').click();
  await page.locator('#payment-begin').waitFor();
  if(option==='prepaid'){
   await page.locator('#consent').check();
   await page.locator('#recurring-consent').check();
   await enrollmentOptions.getByRole('radio',{name:/for 3 months paid up front/}).check();
   assert.equal(await page.locator('#consent').isChecked(),false);checks++;
   assert.equal(await page.locator('#recurring-consent').isChecked(),false);checks++;
   assert.match(await page.locator('#payment-consent-text').textContent(),/now of \$297\.00 CAD/);checks++;
   assert.match(await page.locator('#payment-schedule').textContent(),/\$297\.00 CAD/);checks++;
   assert.match(await page.locator('#payment-enrollment-terms').textContent(),/covers the first 3 months/);checks++;
   assert.match(await page.locator('#payment-recurring-consent').textContent(),/\$99\.00 CAD each month after the first 3 months/);checks++;
  }

  await page.locator('#payment-begin').click();
  assert.match(await page.locator('#payment-status').textContent(),/review and authorize the displayed payment schedule/);checks++;
  await page.locator('#consent').check();
  await page.locator('#payment-begin').click();
  const authorization=months===1?'monthly payments':'payments '+frequency;
  assert.ok((await page.locator('#payment-status').textContent()).includes('Authorize secure card storage and '+authorization));checks++;
  assert.equal(await page.evaluate(()=>window.paymentCalls.length),1);checks++;
  await page.locator('#recurring-consent').check();
  if(option==='prepaid'){
   await page.evaluate(()=>{window.badQuote=true;});
   await page.locator('#payment-begin').click();
   await page.waitForFunction(()=>document.getElementById('payment-status').textContent.includes('review the current payment terms'));
   assert.equal(await page.locator('#payment-card-entry').isHidden(),true);checks++;
   await page.evaluate(()=>{window.badQuote=false;});
  }
  await page.locator('#payment-begin').click();
  await page.getByRole('button',{name:'Pay now',exact:true}).waitFor();
  await page.locator('#recurring-consent').uncheck();
  await page.locator('#recurring-consent').check();
  await page.evaluate(()=>window.sendDelayedCardToken());
  assert.equal(await page.evaluate(()=>window.paymentCalls.filter(c=>c[0]==='complete').length),0);checks++;

  if(option==='prepaid'){
   await page.evaluate(()=>{window.paymentSummary={...window.paymentSummary,enrollment_payment_option:'prepaid',enrollment_payment_option_locked:true,
    scheduled_cents:29700,schedule:[{...window.paymentSummary.schedule[0],amount_cents:29700,status:'failed'}]};});
   await page.locator('#payment-refresh').click();
   assert.equal(await enrollmentOptions.isHidden(),true);checks++;
   assert.match(await page.locator('#payment-consent-text').textContent(),/now of \$297\.00 CAD/);checks++;
   await page.locator('#consent').check();
   await page.locator('#recurring-consent').check();
  }
  await page.locator('#payment-begin').click();
  await page.getByRole('button',{name:'Pay now',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('payment-status').textContent.includes('first payment was received'));
  await page.getByRole('link',{name:'Return to Enrollment'}).waitFor();
  assert.equal(await page.locator('#payment-recurring-consent').isHidden(),true);checks++;
  assert.equal(await enrollmentOptions.isHidden(),true);checks++;
  const consent={consent:true,recurring_consent:true,...(option?{enrollment_payment_option:option}:{})};
  assert.deepEqual(await page.evaluate(()=>window.paymentCalls.filter(c=>c[0]==='complete')),[
   ['complete',{token,payment_token:'hosted-monthly-token',...consent},live?session:undefined],
  ]);checks++;
  assert.deepEqual(await page.evaluate(()=>window.paymentCalls.find(c=>c[0]==='begin')),['begin',{token,...consent},live?session:undefined]);checks++;

  await page.evaluate(()=>{window.paymentSummary={...window.paymentSummary,recurring_state:'payment_method_required',
   schedule:window.paymentSummary.schedule.map(installment=>installment.number===2?{...installment,status:'failed'}:installment)};});
  await page.locator('#payment-refresh').click();
  await page.locator('#payment-begin').waitFor();
  assert.match(await page.locator('#payment-recurring').textContent(),/Use another card for the amount due/);checks++;
  assert.equal(await page.locator('#recurring-consent').isChecked(),false);checks++;
  if(live||option==='prepaid'){
   assert.ok((await page.locator('#payment-consent-text').textContent()).includes('now of '+price));checks++;
   await page.locator('#consent').check();
   await page.locator('#recurring-consent').check();
   await page.locator('#payment-begin').click();
   await page.getByRole('button',{name:'Pay now',exact:true}).waitFor();
   assert.deepEqual(await page.evaluate(()=>window.paymentCalls.at(-1)),['begin',{token,consent:true,recurring_consent:true},'Bearer verified-synthetic-member']);checks++;
  }
  await page.getByRole('button',{name:'Stop Automatic Payments'}).click();
  await page.waitForFunction(()=>document.getElementById('payment-status').textContent.startsWith('Automatic payments stopped.'));
  assert.match(await page.locator('#payment-status').textContent(),currency==='CAD'?/processing can still complete/:/agreement still applies/);checks++;
  assert.match(await page.evaluate(()=>window.confirmMessage),/signed agreement still applies/);checks++;
  assert.deepEqual(await page.evaluate(()=>window.paymentCalls.find(c=>c[0]==='cancel-recurring')),[
   'cancel-recurring',{token},'Bearer verified-synthetic-member',
  ]);checks++;
  assert.equal(await page.getByRole('button',{name:'Stop Automatic Payments'}).isHidden(),true);checks++;
  if(live)completed.push(currency+' '+suffix);
 }

 await page.setContent(read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''));for(const f of ['portal.css','portal-polish.css','portal-shell.css','portal-programs.css','portal-payment-requests.css'])await page.addStyleTag({content:read('portal/'+f)});
 await page.evaluate(()=>{document.getElementById('auth-view').classList.add('hidden');document.getElementById('portal-view').classList.remove('hidden');document.querySelectorAll('.portal-tab').forEach(e=>e.classList.add('hidden'));const panel=document.getElementById('program-access-panel');for(let p=panel;p;p=p.parentElement)p.classList.remove('hidden');document.getElementById('program-access-list').innerHTML='<article class="program-access-card"><div class="program-access-card-head"><div><strong>Holistic Foundations</strong><span>Program Access</span></div><div class="program-access-count">26 Benefits Included</div></div><div class="program-access-sections"><div class="program-access-block"><h3>Included Benefits</h3><div class="program-access-chip-list"><span class="program-access-chip">Wellness Guidance</span><span class="program-access-chip">Fitness Programs</span></div></div><div class="program-access-block"><div class="program-access-course-row"><div class="program-access-course-copy"><strong>Holistic Foundations Course</strong></div><button>Add Course</button></div></div></div><div class="program-access-actions"><button>Manage Benefits</button><button>Manage Course Access</button></div></article>';
  window.staffOffer={plan_code:'holistic_foundations_monthly_99',market_code:'CA',currency:'CAD',
   amount_cents:9900,billing_cadence:'monthly',billing_interval_months:1,minimum_commitment_months:3};
  window.RA_PORTAL={currentUserId:()=>'local-owner',currentStaffRole:()=>'owner',hasPermission:()=>true,
   authClient:{auth:{getSession:async()=>({data:{session:{access_token:'local-fixture'}}}),onAuthStateChange:()=>{}},
    rpc:async name=>({data:name==='production_client_enrollment_state'?window.staffOffer:null,error:null})}};
  window.fixtureWrites=[];
  window.fetch=async(url,opts)=>{
   window.fixtureWrites.push({url,body:JSON.parse(opts.body)});
   return {ok:true,json:async()=>window.staffRequests||[]};
  };
 });await page.addScriptTag({content:read('js/foundations-pricing.js')});
 await page.addScriptTag({content:read('portal/portal-payment-requests.js')});
 for(const size of [{width:1440,height:1000},{width:768,height:1024},{width:390,height:844}]){
  await page.setViewportSize(size);const measurement=await page.evaluate(()=>{const c=document.querySelector('.program-access-card');return {card:c.scrollWidth,client:c.clientWidth,page:document.documentElement.scrollWidth,viewport:innerWidth,offenders:Array.from(document.querySelectorAll('.program-access-panel *')).filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>c.getBoundingClientRect().right-10).map(e=>({class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,scroll:e.scrollWidth,client:e.clientWidth,whiteSpace:getComputedStyle(e).whiteSpace})).slice(0,30)}});assert(measurement.card<=measurement.client+1&&measurement.page<=measurement.viewport+1,JSON.stringify(measurement));checks++;
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contact:{id:'local-client',state:'ON',sales_rep_name:'Approved Rep',referral_source:'Friend / Family',first_source:'Beta Campaign'},contactId:'local-client'}})));await page.waitForFunction(()=>!document.getElementById('payment-requests-section').classList.contains('hidden'));await page.evaluate(()=>{document.getElementById('contact-content').classList.remove('hidden');document.getElementById('contact-drawer').classList.remove('hidden');document.getElementById('contact-drawer').setAttribute('aria-hidden','false');});await page.locator('#payment-request-create').click();await page.locator('dialog.payment-request-dialog').waitFor();const form=page.locator('dialog.payment-request-dialog');
  assert.deepEqual(await form.locator('select[name=product] option').evaluateAll(options=>options.map(o=>o.value)),['program_plan']);checks++;
  assert(await form.locator('select[name=product]').isDisabled());checks++;
  await page.waitForFunction(()=>document.querySelector('dialog.payment-request-dialog input[name=total]').value==='99.00');
  assert.equal(await form.locator('input[name=description]').inputValue(),'holistic_foundations_monthly_99');checks++;
  assert.equal(await form.locator('input[name=market]').inputValue(),'CA');checks++;
  assert.equal(await form.locator('input[name=currency]').inputValue(),'CAD');checks++;
  assert.match(await form.locator('[data-gate]').textContent(),/re-resolved by the server/);checks++;
  assert.equal(await form.locator('input[name=referral_source],input[name=campaign_source],input[name=sales_rep]').count(),0);checks++;
  assert.equal(await form.locator('select[name=plan]').inputValue(),'monthly');checks++;
  assert(await form.locator('select[name=plan]').isDisabled());checks++;
  assert.equal(await form.locator('select[name=count]').count(),0);checks++;
  assert.equal(await form.locator('[data-amount]').count(),1);checks++;
  assert(await page.evaluate(()=>{const d=document.querySelector('dialog.payment-request-dialog');return d.scrollWidth<=d.clientWidth+1&&d.getBoundingClientRect().right<=innerWidth+1&&document.documentElement.scrollWidth<=innerWidth+1}));checks++;
  await page.evaluate(()=>{document.dispatchEvent(new CustomEvent('ra:staff-access-reset'));document.getElementById('contact-drawer').classList.add('hidden');});assert.equal(await form.count(),0);checks++;
  assert.equal(await page.locator('dialog[open]').count(),0);checks++;
 }
 // The same plan code was used for a retired $89 monthly charge and the
 // current $267 quarter. The ledger and create dialog must distinguish them.
 for(const fixture of cases.filter(row=>row.live)){
  const {currency,suffix,amount,months,retired}=fixture;
  await page.evaluate(({currency,suffix,amount,months,retired})=>{
   const ca=currency==='CAD';
   window.staffOffer={plan_code:'holistic_foundations_'+suffix,market_code:ca?'CA':'US',currency,
    amount_cents:amount,billing_cadence:'monthly',billing_interval_months:months,minimum_commitment_months:Math.max(3,months)};
   window.staffRequests=retired?[{...window.staffOffer,product:'program_plan',status:'pending',plan:'monthly',
    monthly_amount_cents:amount,contract_total_cents:null,paid_cents:0}]:[];
   const contact={id:'local-client',country:ca?'CA':'US',state:ca?'ON':'NY'};
   document.getElementById('contact-drawer').classList.remove('hidden');
   document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contact,contactId:contact.id}}));
  },fixture);
  const ledger=page.locator('#payment-requests-list');
  if(retired){
   await ledger.getByText(/Retired offer/).waitFor();
   assert.equal(await ledger.locator('button').count(),0);checks++;
  }
  await page.locator('#payment-request-create').click();
  const form=page.locator('dialog.payment-request-dialog');
  if(retired){
   await form.getByText(/Foundations offer is retired/).waitFor();
   assert.ok(await form.locator('[type=submit]').isDisabled());checks++;
   assert.equal(await form.locator('[data-amount]').count(),0);checks++;
  }else{
   assert.equal(await form.locator('input[name=total]').inputValue(),(amount/100).toFixed(2));checks++;
   assert.equal(await form.locator('input[name=currency]').inputValue(),currency);checks++;
   assert.equal(await form.locator('input[name=description]').inputValue(),'holistic_foundations_'+suffix);checks++;
   const cadence=months===1?'monthly':'every '+months+' months';
   assert.ok((await form.locator('[data-gate]').textContent()).includes('authorize billing '+cadence));checks++;
   assert.ok(await form.locator('[type=submit]').isEnabled());checks++;
  }
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:staff-access-reset')));
  assert.equal(await form.count(),0);checks++;
 }
 await page.evaluate(() => {
  window.staffOffer = null;
  window.invoiceWrites = [];
  window.invoiceRow = null;
  window.canManageInvoices = true;
  window.RA_PORTAL.hasPermission = key => key === 'finance.view' || window.canManageInvoices;
  window.fetch = async (url, options) => {
   const action = url.split('/').at(-1);
   const body = JSON.parse(options.body);
   window.invoiceWrites.push({action, body});
   if (action === 'staff-list') return {ok: true, json: async () => []};
   if (action === 'staff-invoice-list') return {ok: true, json: async () => window.invoiceRow ? [window.invoiceRow] : []};
   if (action === 'staff-invoice-create') {
    window.invoiceRow = {id: 'test-invoice', description: body.description, total_cents: body.total_cents,
     currency: 'CAD', ledger_paid_cents: 0, status: 'draft'};
   } else if (action === 'staff-invoice-send') {
    Object.assign(window.invoiceRow, {status: 'sent', sent_at: '2026-12-03T00:00:00Z', provider_mode: 'sandbox'});
   } else if (action === 'staff-invoice-reconcile') {
    window.invoiceRow.status = 'reconciled';
   } else if (action === 'staff-invoice-mark-paid') {
    window.invoiceRow.status = 'paid';
   }
   return {ok: true, json: async () => window.invoiceRow};
  };
 });
 await page.addScriptTag({content: read('portal/portal-invoices.js')});
 await page.evaluate(() => {
  document.getElementById('contact-content').classList.remove('hidden');
  document.getElementById('contact-drawer').classList.remove('hidden');
  document.getElementById('contact-drawer').setAttribute('aria-hidden', 'false');
  document.dispatchEvent(new CustomEvent('ra:contact-opened', {detail: {contact: {id: 'local-client', country: 'CA'}}}));
 });
 const invoices = page.locator('#invoices-section');
 const invoiceList = invoices.locator('#invoices-list');
 await invoices.getByRole('button', {name: 'Create invoice'}).click();
 const invoiceForm = page.getByRole('dialog', {name: 'Create invoice'});
 await invoiceForm.getByLabel('Description').fill('Local consultation');
 await invoiceForm.getByLabel('Amount in the contact’s currency').fill('42.50');
 await invoiceForm.getByRole('button', {name: 'Create draft'}).click();
 await invoiceList.getByText(/CAD.*42\.50.*Draft/).waitFor(); checks++;
 await invoiceList.getByRole('button', {name: 'Send invoice'}).click();
 await invoiceList.getByText(/Awaiting payment/).waitFor(); checks++;
 await page.evaluate(() => Object.assign(window.invoiceRow, {status: 'payment_received', ledger_paid_cents: 4250}));
 await invoices.getByRole('button', {name: 'Refresh invoices'}).click();
 await invoiceList.getByText(/Ledger balance.*42\.50/).waitFor(); checks++;
 assert.equal(await invoiceList.getByRole('button', {name: 'Mark paid'}).count(), 0); checks++;
 await invoiceList.getByRole('button', {name: 'Reconcile'}).click();
 await invoiceList.getByText(/Reconciled/).waitFor();
 await invoiceList.getByRole('button', {name: 'Mark paid'}).click();
 await invoiceList.getByText(/42\.50.*Paid/).waitFor(); checks++;
 assert.deepEqual(await page.evaluate(() => window.invoiceWrites.filter(write => write.action.startsWith('staff-invoice-') && write.action !== 'staff-invoice-list')
  .map(write => write.action)), ['staff-invoice-create', 'staff-invoice-send', 'staff-invoice-reconcile', 'staff-invoice-mark-paid']); checks++;
 await page.evaluate(() => { window.canManageInvoices = false; });
 await invoices.getByRole('button', {name: 'Refresh invoices'}).click();
 assert(await invoices.getByRole('button', {name: 'Create invoice'}).isDisabled()); checks++;
 await page.evaluate(() => document.dispatchEvent(new CustomEvent('ra:staff-access-reset')));
 assert(await invoices.isHidden()); checks++;
 assert.deepEqual(errors,[]);assert(!(await page.evaluate(()=>window.fixtureWrites)).some(r=>r.url.endsWith('staff-create')));console.log(JSON.stringify({checks,completed,viewports:[1440,768,390],errors,providerCalls:0,hostedWrites:0}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
