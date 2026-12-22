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
  const invoice={...summary,product:'custom',currency:'CAD',merchant_route:'CA_NMI',payer_name:'Invoice Payer',description:'Sandbox invoice',
   plan:'one_time',paid_cents:2500,scheduled_cents:10000,contract_total_cents:12500,
   schedule:[{number:1,amount_cents:10000,due_at:'2026-01-01T00:00:00Z',status:'pending'}],
   invoice:{line_items:[{description:'Line 1',amount_cents:8000},{description:'Line 2',amount_cents:4500}],
    due_date:'2027-01-01',note:'Invoice note'}};
  window.paymentCalls=[];
  window.fetch=async (url,opts)=>{
   const action=url.split('/').at(-1);
   window.paymentCalls.push([action,JSON.parse(opts.body)]);
   const result=action==='begin'?{gateway:'nmi',mode:'sandbox',tokenizationKey:'browser-fixture',invoice_amount_cents:10000}:action==='complete'?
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
 assert.match(await page.locator('#payment-totals').textContent(),/\$125\.00 CAD/);checks++;
 assert.match(await page.locator('#payment-totals').textContent(),/Balance due\$100\.00 CAD/);checks++;
 assert.equal(await page.locator('#payment-invoice-lines li').count(),2);checks++;
 assert.equal(await page.locator('#payment-invoice-note').textContent(),'Invoice note');checks++;
 assert(await page.locator('#payment-schedule-block').isHidden());checks++;
 await page.locator('#consent').check();await page.locator('#payment-begin').click();
 await page.getByRole('button',{name:'Pay now',exact:true}).click();
 await page.waitForFunction(()=>document.getElementById('payment-status').textContent.includes('Payment received'));
 assert.deepEqual(await page.evaluate(()=>window.paymentCalls),[
  ['summary',{token:paymentLinkToken}],['begin',{token:paymentLinkToken,consent:true,invoice_amount_cents:10000}],
  ['complete',{token:paymentLinkToken,payment_token:'hosted-token-fixture',consent:true,invoice_amount_cents:10000}],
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

 // Exercise the pinned TEST origin entirely in memory. All other requests are blocked by the context.
 const previewOrigin='https://deploy-preview-350--revitalizedacademy.netlify.app';
 await context.route(previewOrigin+'/pay/*',route=>route.fulfill({
  status:200,body:read('pay/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''),contentType:'text/html'
 }));
 for(const {currency,option,tokenCharacter} of [
  {currency:'CAD',option:'monthly',tokenCharacter:'c'},
  {currency:'CAD',option:'prepaid',tokenCharacter:'p'},
  {currency:'USD',tokenCharacter:'u'},
 ]){
  const token=tokenCharacter.repeat(43);
  const monthlyAmount=currency==='CAD'?9900:8900;
  const initialAmount=option==='prepaid'?26700:monthlyAmount;
  const monthlyPrice='$'+(monthlyAmount/100).toFixed(2)+' '+currency;
  await page.goto((option?previewOrigin:'https://fixture.invalid')+'/pay/'+token);
  await page.addStyleTag({content:read('pay/payment.css')});
  await page.evaluate(({currency,option,initialAmount,monthlyAmount,summary})=>{
   const first={number:1,amount_cents:monthlyAmount,due_at:'2026-01-01T00:00:00Z',status:'pending'};
   const second={...first,number:2,due_at:option==='prepaid'?'2026-04-01T00:00:00Z':'2026-02-01T00:00:00Z'};
   window.paymentSummary={...summary,product:'program_plan',plan:'monthly',contract_total_cents:null,
    currency,merchant_route:currency==='CAD'?'CA_NMI':'US_NMI',paid_cents:0,
    minimum_commitment_months:3,minimum_contract_amount_cents:26700,monthly_amount_cents:monthlyAmount,
    post_commitment_behavior:'continues_month_to_month',scheduled_cents:monthlyAmount,schedule:[first],next_due_at:first.due_at,
    description:'Holistic Foundations 3-Month Commitment',checkout_disclosure:null,terms_url:null};
   if(option)Object.assign(window.paymentSummary,{
    plan_code:'holistic_foundations_3_month',enrollment_payment_option:'monthly',enrollment_payment_option_locked:false,
    enrollment_payment_options:{monthly:{initial_amount_cents:monthlyAmount,prepaid_months:1},prepaid:{initial_amount_cents:26700,prepaid_months:3}},
   });
   window.RVA_PUBLIC_CONFIG={supabaseUrl:'https://example.invalid',supabaseKey:'local'};
   window.supabase={createClient:()=>({auth:{getSession:async()=>({data:{session:{access_token:'verified-synthetic-member'}}})}})};
   window.paymentCalls=[];
   window.fetch=async(url,options)=>{
    const action=url.split('/').at(-1);
    const body=JSON.parse(options.body);
    window.paymentCalls.push([action,body,options.headers.Authorization]);
    if(action==='begin')return {ok:true,json:async()=>({gateway:'nmi',mode:'sandbox',tokenizationKey:'browser-fixture',
     ...(body.enrollment_payment_option?{enrollment_payment_option:option,initial_amount_cents:window.badQuote?1:initialAmount}:{})})};
    if(action==='complete'){
     window.paymentSummary={...window.paymentSummary,status:'pending',recurring_state:'active',paid_cents:initialAmount,
      next_due_at:second.due_at,schedule:[{...first,amount_cents:initialAmount,status:'paid'},second],
      ...(option?{enrollment_payment_option:option,enrollment_payment_option_locked:true}:{})};
    }
    if(action==='cancel-recurring'){
     window.paymentSummary={...window.paymentSummary,recurring_state:'cancelled',next_due_at:null,scheduled_cents:0,schedule:[{...first,status:'paid'}]};
     return {ok:true,json:async()=>({recurring_state:'cancelled',in_flight:currency==='CAD'})};
    }
    return {ok:true,json:async()=>window.paymentSummary};
   };
   window.RVANmiCard={acceptance:!!option,mount:async(area,configuration,options)=>{
    if(configuration.gateway!=='nmi')throw Error('Wrong secure card widget');
    const button=document.createElement('button');
    button.textContent=options.buttonLabel;
    button.onclick=()=>options.onToken('hosted-monthly-token');
    window.sendDelayedCardToken=()=>options.onToken('stale-token');
    area.append(button);
    return ()=>button.remove();
   }};
   window.confirm=message=>{window.confirmMessage=message;return true;};
  },{currency,option,initialAmount,monthlyAmount,summary});
  await page.addScriptTag({content:read('pay/payment.js')});
  await page.waitForFunction(()=>!document.getElementById('payment-details').hidden);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));checks++;
  assert.ok((await page.locator('#payment-totals').textContent()).includes(monthlyPrice));checks++;
  const terms=await page.locator('#payment-enrollment-terms').textContent();
  if(option){
   assert.ok(terms.includes(monthlyPrice+' each month for the first three months'));checks++;
   assert.doesNotMatch(terms,/\$267|\$89/);checks++;
  }else{assert.match(terms,/3 monthly payments totaling \$267\.00 USD/);checks++;}
  assert.match(await page.locator('#payment-enrollment-terms').textContent(),/continues monthly without a new minimum commitment/);checks++;
  assert.equal(await page.getByRole('link',{name:/signed agreement for cancellation/}).getAttribute('href'),'/member/#agreements');checks++;
  const recurring=await page.locator('#payment-recurring-consent').textContent();
  assert.match(recurring,/store my payment method/);checks++;
  assert.ok(recurring.includes(monthlyPrice+' each month'));checks++;
  assert.equal(await page.locator('#payment-update-card').count(),0);checks++;
  const enrollmentOptions=page.getByRole('group',{name:'Choose how to pay'});
  if(option){
   await enrollmentOptions.waitFor();
   assert.equal(await enrollmentOptions.getByRole('radio',{name:/default/}).isChecked(),true);checks++;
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
   await enrollmentOptions.getByRole('radio',{name:/first three months/}).check();
   assert.equal(await page.locator('#consent').isChecked(),false);checks++;
   assert.equal(await page.locator('#recurring-consent').isChecked(),false);checks++;
   assert.match(await page.locator('#payment-consent-text').textContent(),/upfront payment of \$267\.00 CAD for the first three months/);checks++;
   assert.match(await page.locator('#payment-schedule').textContent(),/\$267\.00 CAD/);checks++;
   assert.match(await page.locator('#payment-enrollment-terms').textContent(),/\$267\.00 CAD up front for the first three months.*\$99\.00 CAD per month start in month four/);checks++;
   assert.match(await page.locator('#payment-recurring-consent').textContent(),/\$99\.00 CAD each month after the first 3 months/);checks++;
  }

  await page.locator('#consent').check();
  await page.locator('#payment-begin').click();
  assert.match(await page.locator('#payment-status').textContent(),/Authorize secure card storage and monthly payments/);checks++;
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
   await page.evaluate(()=>{window.paymentSummary={...window.paymentSummary,status:'failed',recurring_state:'payment_method_required',
    enrollment_payment_option:'prepaid',enrollment_payment_option_locked:true,
    scheduled_cents:26700,schedule:[{...window.paymentSummary.schedule[0],amount_cents:26700,status:'failed'}]};});
   await page.locator('#payment-refresh').click();
   assert.equal(await enrollmentOptions.isHidden(),true);checks++;
   assert.match(await page.locator('#payment-consent-text').textContent(),/upfront payment of \$267\.00 CAD for the first three months/);checks++;
   await page.locator('#consent').check();
   await page.locator('#recurring-consent').check();
  }
  await page.locator('#payment-begin').click();
  const retryAuth=option==='prepaid'?'Bearer verified-synthetic-member':undefined;
  assert.equal(await page.evaluate(()=>window.paymentCalls.at(-1)[2]),retryAuth);checks++;
  await page.getByRole('button',{name:'Pay now',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('payment-status').textContent.includes('first payment was received'));
  await page.getByRole('link',{name:'Return to Enrollment'}).waitFor();
  assert.equal(await page.locator('#payment-recurring-consent').isHidden(),true);checks++;
  assert.equal(await enrollmentOptions.isHidden(),true);checks++;
  const consent={consent:true,recurring_consent:true,...(option?{enrollment_payment_option:option,enrollment_initial_cents:initialAmount,enrollment_monthly_cents:monthlyAmount}:{})};
  assert.deepEqual(await page.evaluate(()=>window.paymentCalls.filter(c=>c[0]==='complete')),[
   ['complete',{token,payment_token:'hosted-monthly-token',...consent},retryAuth],
  ]);checks++;
  assert.deepEqual(await page.evaluate(()=>window.paymentCalls.find(c=>c[0]==='begin')),['begin',{token,...consent},undefined]);checks++;

  await page.evaluate(()=>{window.paymentSummary={...window.paymentSummary,recurring_state:'payment_method_required',
   schedule:window.paymentSummary.schedule.map(installment=>installment.number===2?{...installment,status:'failed'}:installment)};});
  await page.locator('#payment-refresh').click();
  await page.locator('#payment-begin').waitFor();
  assert.match(await page.locator('#payment-recurring').textContent(),/Use another card for the amount due/);checks++;
  assert.equal(await page.locator('#recurring-consent').isChecked(),false);checks++;
  if(option==='prepaid'){
   assert.match(await page.locator('#payment-consent-text').textContent(),/now of \$99\.00 CAD/);checks++;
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
 }

 await page.setContent(read('portal/index.html').replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi,'').replace(/<link[^>]*>/gi,''));for(const f of ['portal.css','portal-programs.css','portal-shell.css','portal-polish.css','portal-payment-requests.css','portal-dashboard-switcher.css','affiliate-office/shell.css'])await page.addStyleTag({content:read('portal/'+f)});
 await page.evaluate(()=>{document.getElementById('auth-view').classList.add('hidden');document.getElementById('portal-view').classList.remove('hidden');document.querySelectorAll('.portal-tab').forEach(e=>e.classList.add('hidden'));const panel=document.getElementById('program-access-panel');for(let p=panel;p;p=p.parentElement)p.classList.remove('hidden');document.getElementById('program-access-list').innerHTML='<article class="program-access-card"><div class="program-access-card-head"><div><strong>Holistic Foundations</strong><span>Program Access</span></div><div class="program-access-count">26 Benefits Included</div></div><div class="program-access-sections"><div class="program-access-block"><h3>Included Benefits</h3><div class="program-access-chip-list"><span class="program-access-chip">Wellness Guidance</span><span class="program-access-chip">Fitness Programs</span></div></div><div class="program-access-block"><div class="program-access-course-row"><div class="program-access-course-copy"><strong>Holistic Foundations Course</strong></div><button>Add Course</button></div></div></div><div class="program-access-actions"><button>Manage Benefits</button><button>Manage Course Access</button></div></article>';
  window.RA_PORTAL={authClient:{auth:{getSession:async()=>({data:{session:{access_token:'local-fixture'}}}),onAuthStateChange:()=>{}},rpc:async(name)=>({data:name==='production_client_enrollment_state'?{plan_code:'holistic_foundations_3_month',market_code:'CA',currency:'CAD',amount_cents:9900,billing_cadence:'monthly'}:null,error:null})},hasPermission:()=>true};window.fixtureWrites=[];window.fetch=async(url,opts)=>{window.fixtureWrites.push({url,body:JSON.parse(opts.body)});return{ok:true,json:async()=>url.endsWith('/staff-checkout-safety')?{checkout:'test'}:[]}};
 });await page.addScriptTag({content:read('portal/portal-payment-requests.js')});
 for(const size of [{width:1440,height:1000},{width:768,height:1024},{width:390,height:844}]){
  await page.setViewportSize(size);const measurement=await page.evaluate(()=>{const c=document.querySelector('.program-access-card');return {card:c.scrollWidth,client:c.clientWidth,page:document.documentElement.scrollWidth,viewport:innerWidth,offenders:Array.from(document.querySelectorAll('.program-access-panel *')).filter(e=>e.scrollWidth>e.clientWidth+1||e.getBoundingClientRect().right>c.getBoundingClientRect().right-10).map(e=>({class:e.className,width:e.getBoundingClientRect().width,right:e.getBoundingClientRect().right,scroll:e.scrollWidth,client:e.clientWidth,whiteSpace:getComputedStyle(e).whiteSpace})).slice(0,30)}});assert(measurement.card<=measurement.client+1&&measurement.page<=measurement.viewport+1,JSON.stringify(measurement));checks++;
  await page.evaluate(()=>document.dispatchEvent(new CustomEvent('ra:contact-opened',{detail:{contact:{id:'local-client',state:'ON',sales_rep_name:'Approved Rep',referral_source:'Friend / Family',first_source:'Beta Campaign'},contactId:'local-client'}})));await page.waitForFunction(()=>!document.getElementById('payment-requests-section').classList.contains('hidden'));await page.evaluate(()=>{document.getElementById('contact-content').classList.remove('hidden');document.getElementById('contact-drawer').classList.remove('hidden');document.getElementById('contact-drawer').setAttribute('aria-hidden','false');});await page.locator('#payment-request-create').click();await page.locator('dialog.payment-request-dialog').waitFor();const form=page.locator('dialog.payment-request-dialog');
  assert.deepEqual(await form.locator('select[name=product] option').evaluateAll(options=>options.map(o=>o.value)),['program_plan']);checks++;
  assert(await form.locator('select[name=product]').isDisabled());checks++;
  await page.waitForFunction(()=>document.querySelector('dialog.payment-request-dialog input[name=total]').value==='99.00');
  await form.getByText(/TEST · No live funds/).waitFor();
  assert.equal(await form.locator('[type=submit]').isDisabled(),false);checks++;
  assert.equal(await form.locator('input[name=description]').inputValue(),'holistic_foundations_3_month');checks++;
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
 await page.evaluate(() => {
  window.invoiceWrites = [];
  window.invoiceRow = null;
  window.canManageInvoices = true;
  window.RA_PORTAL.hasPermission = key => key === 'finance.view' || window.canManageInvoices;
  window.RA_PORTAL.authClient.from = table => {
   if (table !== 'admin_people_directory') throw Error('Unexpected client search table.');
   const query = {
    select: () => query, or: () => query, order: () => query,
    limit: async () => ({data: [{id: 'local-client', first_name: 'Local', last_name: 'Client', email: 'test@example.invalid'}]}),
   };
   return query;
  };
  window.fetch = async (url, options) => {
   const action = url.split('/').at(-1);
   const body = JSON.parse(options.body);
   window.invoiceWrites.push({action, body});
   if (action === 'staff-list') return {ok: true, json: async () => []};
   if (action === 'staff-invoice-list') return {ok: true, json: async () => window.invoiceRow ? [window.invoiceRow] : []};
   if (action === 'staff-invoice-global-list') {
    const matching = window.invoiceRow && (!body.status || body.status === window.invoiceRow.status) &&
     (!body.contact_id || body.contact_id === window.invoiceRow.contact_id);
    return {ok: true, json: async () => ({
     invoices: matching ? [window.invoiceRow] : [],
     has_more: false,
    })};
   }
   if (action === 'staff-invoice-create') {
    window.invoiceRow = {id: 'test-invoice', description: body.line_items[0].description,
     total_cents: body.line_items.reduce((total, entry) => total + entry.amount_cents, 0),
     kind: 'generic', currency: 'CAD', ledger_paid_cents: 0, status: 'draft', contact_id: body.contact_id,
     client_name: 'Local Client', due_date: body.due_date, line_items: body.line_items, can_edit: true, can_send: true};
   } else if (action === 'staff-invoice-edit') {
    Object.assign(window.invoiceRow, {due_date: body.due_date, note: body.note, line_items: body.line_items});
   } else if (action === 'staff-invoice-send') {
    Object.assign(window.invoiceRow, {status: 'sent', sent_at: '2026-12-03T00:00:00Z', recipient: 'test@example.invalid',
     provider_mode: 'sandbox', can_edit: false, can_send: false, can_external: true});
   } else if (action === 'staff-invoice-external') {
    Object.assign(window.invoiceRow, {status: 'partially_paid', ledger_paid_cents: body.amount_cents,
     payments: [{method: 'external', amount_cents: body.amount_cents, received_date: body.received_date, method_note: body.method_note}]});
   } else if (action === 'staff-invoice-reconcile') {
    window.invoiceRow.status = 'reconciled';
   } else if (action === 'staff-invoice-mark-paid') {
    window.invoiceRow.status = 'paid';
   } else if (action === 'staff-nmi-reverse') {
    window.invoiceRow.reversals = [{purpose: body.purpose, status: 'failed', reason_category: 'not_settled',
     reason: body.reason, issued_by_name: 'Local staff', issued_at: '2026-12-14T12:00:00Z', amount_cents: 4250}];
    return {ok: true, json: async () => ({status: 'failed', reason_category: 'not_settled'})};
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
 await invoiceForm.getByLabel('Amount (CAD)').fill('32.50');
 await invoiceForm.getByRole('button', {name: 'Add line item'}).click();
 await invoiceForm.getByLabel('Description').nth(1).fill('Follow-up');
 await invoiceForm.getByLabel('Amount (CAD)').nth(1).fill('10.00');
 await invoiceForm.getByLabel('Due date').fill('2027-01-15');
 assert.match(await invoiceForm.locator('output').textContent(), /42\.50/); checks++;
 await invoiceForm.getByRole('button', {name: 'Create draft'}).click();
 await invoiceList.getByText(/CAD.*42\.50.*Draft/).waitFor(); checks++;
 await invoiceList.getByRole('button', {name: 'Edit draft'}).click();
 const editForm = page.getByRole('dialog', {name: 'Edit invoice draft'});
 await editForm.getByLabel('Note to client').fill('Consultation and follow-up.');
 await editForm.getByRole('button', {name: 'Save draft'}).click();
 await invoiceList.getByText(/Note to client.*Consultation and follow-up/).waitFor(); checks++;
 await invoiceList.getByRole('button', {name: 'Send invoice'}).click();
 await invoiceList.getByText(/Awaiting payment/).waitFor(); checks++;
 await invoiceList.getByText(/Sent .* to test@example\.invalid/).waitFor(); checks++;
 assert.equal(await invoiceList.getByRole('button', {name: 'Edit draft'}).count(), 0); checks++;

 await page.evaluate(() => {
  document.getElementById('contact-drawer').classList.add('hidden');
  document.dispatchEvent(new CustomEvent('ra:contact-closed'));
 });
 await page.setViewportSize({width:1440,height:1000});
 await page.addScriptTag({content:read('portal/portal-shell.js')});
 await page.evaluate(() => document.dispatchEvent(new CustomEvent('ra:permissions-loaded')));
 await page.locator('.office-nav button[data-workspace="invoices"]').click();
 const globalInvoices = page.locator('#global-invoices-panel');
 await globalInvoices.getByRole('link', {name: 'Local Client'}).waitFor();
 assert.match(await globalInvoices.getByRole('link', {name: 'Local Client'}).getAttribute('href'), /contact=local-client#invoices$/); checks++;
 await globalInvoices.getByLabel('Find a client').fill('Local Cli');
 await globalInvoices.getByText('Choose a client from the results.').waitFor();
 await globalInvoices.getByLabel('Client', {exact: true}).selectOption('local-client');
 await globalInvoices.getByLabel('Status', {exact: true}).selectOption('paid');
 await globalInvoices.getByRole('button', {name: 'Apply filters'}).click();
 await globalInvoices.getByText('No invoices match these filters.').waitFor(); checks++;
 assert.equal(await page.evaluate(() => window.invoiceWrites.filter(write => write.action === 'staff-invoice-global-list').at(-1).body.contact_id),
  'local-client'); checks++;
 await globalInvoices.getByLabel('Status', {exact: true}).selectOption('sent');
 await globalInvoices.getByRole('button', {name: 'Apply filters'}).click();
 await globalInvoices.getByRole('button', {name: 'Record external payment'}).click();
 const externalForm = page.getByRole('dialog', {name: 'Record external payment'});
 await externalForm.getByLabel('Amount (CAD)').fill('10.00');
 await externalForm.getByLabel('Date received').fill('2026-12-01');
 await externalForm.getByLabel('Method note').fill('e-transfer');
 await externalForm.getByRole('button', {name: 'Save payment'}).click();
 await globalInvoices.getByText('External payment recorded.').waitFor(); checks++;
 await globalInvoices.getByLabel('Status', {exact: true}).selectOption('partially_paid');
 await globalInvoices.getByRole('button', {name: 'Apply filters'}).click();
 await globalInvoices.getByRole('cell', {name: 'Partially paid'}).waitFor(); checks++;
 for (const size of [{width:1440,height:1000},{width:390,height:844}]) {
  await page.setViewportSize(size);
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)); checks++;
 }

 await page.evaluate(() => {
  document.getElementById('contact-drawer').classList.remove('hidden');
  document.getElementById('contact-content').classList.remove('hidden');
  document.dispatchEvent(new CustomEvent('ra:contact-opened', {detail: {contact: {id: 'local-client', country: 'CA'}}}));
 });
 await invoiceList.getByText(/External payment .* e-transfer/).waitFor(); checks++;
 await page.evaluate(() => Object.assign(window.invoiceRow, {kind: undefined, status: 'payment_received', ledger_paid_cents: 4250}));
 await invoices.getByRole('button', {name: 'Refresh invoices'}).click();
 await invoiceList.getByText(/Ledger balance.*42\.50/).waitFor(); checks++;
 assert.equal(await invoiceList.getByRole('button', {name: 'Mark paid'}).count(), 0); checks++;
 await invoiceList.getByRole('button', {name: 'Reconcile'}).click();
 await invoiceList.getByText(/Reconciled/).waitFor();
 await invoiceList.getByRole('button', {name: 'Mark paid'}).click();
 await invoiceList.getByText(/42\.50.*Paid/).waitFor(); checks++;
 assert.deepEqual(await page.evaluate(() => window.invoiceWrites.filter(write => write.action.startsWith('staff-invoice-') && write.action !== 'staff-invoice-list')
  .filter(write => write.action !== 'staff-invoice-global-list').map(write => write.action)),
  ['staff-invoice-create', 'staff-invoice-edit', 'staff-invoice-send', 'staff-invoice-external', 'staff-invoice-reconcile', 'staff-invoice-mark-paid']); checks++;
 await page.evaluate(() => Object.assign(window.invoiceRow, {attempt_id: 'local-attempt', can_reverse_void: true}));
 await invoices.getByRole('button', {name: 'Refresh invoices'}).click();
 await invoiceList.getByRole('button', {name: 'Refund', exact: true}).click();
 const reversalForm = page.getByRole('dialog', {name: 'Refund invoice payment'});
 await reversalForm.getByLabel('Reason').fill('Duplicate service payment');
 await reversalForm.getByRole('button', {name: 'Issue full refund'}).click();
 await invoiceList.getByText(/has not settled yet.*Contact the payments administrator.*Local staff.*Duplicate service payment/).waitFor(); checks++;
 await page.evaluate(() => {
  window.canManageInvoices = false;
  document.dispatchEvent(new CustomEvent('ra:permissions-loaded'));
 });
 assert(await invoices.isHidden()); checks++;
 assert(await page.locator('.office-nav button[data-workspace="invoices"]').isHidden()); checks++;
 const globalRequests = () => page.evaluate(() => window.invoiceWrites.filter(write => write.action === 'staff-invoice-global-list').length);
 const beforeDeniedRoute = await globalRequests();
 await page.evaluate(() => { window.location.hash = 'invoices'; });
 await page.waitForFunction(() => window.location.hash === '#dashboard');
 assert(await globalInvoices.isHidden()); checks++;
 assert.equal(await globalRequests(), beforeDeniedRoute); checks++;
 await page.evaluate(() => document.dispatchEvent(new CustomEvent('ra:staff-access-reset')));
 assert(await invoices.isHidden()); checks++;
 assert.deepEqual(errors,[]);assert(!(await page.evaluate(()=>window.fixtureWrites)).some(r=>r.url.endsWith('staff-create')));console.log(JSON.stringify({checks,viewports:[1440,768,390],errors,providerCalls:0,hostedWrites:0}));
}finally{await browser.close();}})().catch(e=>{console.error(e);process.exitCode=1});
