'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync('portal/' + file, 'utf8');

function fixture(t, module, rows) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'https://billing.example.invalid/portal/' });
  t.after(() => window.close());
  const writes = [], reads = new Map();
  const staff = {userId: 'staff'};
  const authClient = {
    auth: {getSession: async () => ({data: {session: {user: {id: staff.userId}, access_token: 'staff-token'}}})},
    from(table) {
      return {
        data: rows[table],
        select(fields) {
          if (table === 'payment_records') assert.doesNotMatch(fields, /reference_number|\*/);
          if (!reads.has(table)) reads.set(table, fields);
          return this;
        },
        eq() { return this; }, in() { return this; }, order() { return this; }, limit() { return this; },
        or() { return this; }, maybeSingle() { return this; },
      };
    },
    async rpc(name, args) {
      if (name === 'staff_billing_subscription_list') {
        reads.set(name, structuredClone(args));
        return { data: rows.subscriptions || [] };
      }
      if (name === 'staff_manual_receipt_references') {
        reads.set(name, structuredClone(args));
        return { data: {manual: 'receipt-1'} };
      }
      if (name === 'staff_enrollment_billing_summary') {
        reads.set(name, structuredClone(args));
        return { data: rows.journey_enrollment_activations };
      }
      writes.push([name, structuredClone(args)]);
      return { error: null };
    },
    functions: {
      async invoke(name, { body }) {
        if (body.action !== 'get_capabilities') writes.push([name, structuredClone(body)]);
        return { data: { ok: true, role: 'owner', permissions: {
          'finance.record_payment': true, 'finance.reverse_payment': true,
        } } };
      },
    },
  };
  window.RA_PORTAL = {
    authClient, hasPermission: () => true, titleCase: value => value, formatDate: value => value,
    loadDashboard: async () => {},
    captureStaffSession: () => staff, isStaffSessionCurrent: session => session === staff,
    createAuthenticatedTaskGuard: () => ({begin: () => 1, current: () => true, cancel: () => {}}),
    showStatus(el, message) { el.textContent = message; },
  };
  window.fetch = async (url, {headers, body}) => {
    assert.equal(headers.Authorization, 'Bearer staff-token');
    writes.push([url, JSON.parse(body)]);
    rows.subscriptions = [{
      membership_id: 'membership', contact_id: 'contact', billing_plan_id: 'plan', managed: true, subscription_id:'subscription', amount_cents:9900, currency:'CAD', billing_interval:'monthly', interval_count:1,
      status: 'pending', can_link: true, provider_customer_id: 'private-id',
    }];
    return Response.json({subscription: rows.subscriptions[0], url: '/pay/subscription/#' + 'a'.repeat(43)});
  };
  if (module === 'portal-client-billing.js') window.eval(read('portal-billing.js'));
  window.eval(read(module));
  return {
    window, writes, reads,
    el: id => window.document.getElementById(id),
    open: async (name, detail) => {
      window.document.dispatchEvent(new window.CustomEvent(name, { detail }));
      await settle();
    },
  };
}

test('Manage Billing reads and saves plan details without gateway settings or identifiers', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-client-billing.js', {
    program_catalog: [],
    billing_plans: [{ id: 'plan', name: 'Monthly', billing_interval: 'monthly', interval_count: 1, amount_cents: 9900, currency: 'CAD' }],
    client_memberships: [{ id: 'membership', status: 'active' }],
  });
  await open('ra:contact-opened', { contact: { id: 'contact' }, contactId: 'contact' });
  el('client-billing-manage').click();
  const form = el('client-billing-form');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|customer-id|subscription-id|private-id/i);
  assert.equal(reads.has('membership_subscriptions'), false);
  assert.deepEqual(reads.get('staff_billing_subscription_list'), {p_contact: 'contact'});
  assert.doesNotMatch(reads.get('billing_plans'), /provider|gateway|\*/i);
  assert.equal(el('client-billing-subscription-status').tagName, 'OUTPUT');
  el('client-billing-plan').value = 'plan';
  form.insertAdjacentHTML('beforeend', '<input id="client-billing-provider" name="p_provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.deepEqual(writes, [['/api/billing-subscriptions/staff-assign', {
    membership_id: 'membership', billing_plan_id: 'plan',
  }]]);
  assert.equal(el('client-billing-subscription-status').textContent, 'Pending payment setup');
  assert.doesNotMatch(form.outerHTML + el('client-billing-summary').outerHTML, /private-id/i);
  window.RA_PORTAL.hasPermission = () => false;
  form.requestSubmit();
  assert.equal(writes.length, 1);
});

test('manual receipts keep cash and waiver support without offering or sending a provider', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-overrides.js', {
    journey_enrollment_activations: { id: 'activation', currency: 'CAD', amount_cents: 9900 },
    payment_records: [
      { id: 'gateway', status: 'recorded', payment_method: 'integrated_processor', reference_number: 'private-id' },
      { id: 'manual', status: 'recorded', payment_method: 'cash' },
    ],
    program_catalog: [], admin_manual_override_history: [],
  });
  window.RA_JOURNEY = {
    getJourney: () => ({ journey_id: 'journey' }),
    getSteps: () => [{ id: 'step', step_key: 'payment_agreement', step_type: 'payment' }],
  };
  await open('ra:open-override', { step_id: 'step' });
  const form = el('override-payment-form');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|paypal|stripe|authorize.net|integrated_processor/i);
  assert.equal(reads.has('journey_enrollment_activations'), false);
  assert.deepEqual(reads.get('staff_enrollment_billing_summary'), {p_journey_id: 'journey'});
  assert.deepEqual(reads.get('staff_manual_receipt_references'), {p_journey_id: 'journey'});
  assert.doesNotMatch(reads.get('payment_records'), /\*|provider|merchant_route|reference/);
  const history = el('override-payment-history');
  assert.match(history.textContent, /Historical payment/);
  assert.doesNotMatch(history.firstElementChild.textContent, /private-id|Reverse/);
  assert.match(history.lastElementChild.textContent, /receipt-1.*Reverse/);
  assert.ok(form.querySelector('option[value="complimentary_waived"]'));
  el('override-reason').value = 'Synthetic receipt';
  el('override-payment-method').value = 'cash';
  form.insertAdjacentHTML('beforeend', '<input id="override-payment-provider" name="provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.equal(writes.length, 1);
  const [[name, body]] = writes;
  assert.equal(name, 'journey-override');
  assert.equal(body.action, 'record_payment');
  assert.equal(body.payment_method, 'cash');
  assert.equal(body.amount_cents, 9900);
  assert.equal(body.currency, 'CAD');
  assert.equal(body.reference_number, '');
  assert.ok(!Object.keys(body).some(key => /provider|gateway/.test(key)));
});

const billingRows = () => ({
  client_access: {membership_id: 'primary'},
  client_memberships: {id: 'primary'},
  billing_plans: [{id: 'standard', name: 'Monthly', billing_interval: 'monthly', amount_cents: 1200, currency: 'CAD'}],
  membership_subscriptions: {billing_plan_id: 'standard', status: 'active', started_at:'2026-01-01T12:00:56Z'},
});

test('a payment link needs a current safety result and labels test and live checkouts separately', async t => {
  const {el,open,window}=fixture(t,'portal-payment-requests.js',{});
  window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  const db=window.RA_PORTAL.authClient;
  db.auth={getSession:async()=>({data:{session:{access_token:'fixture'}}})};
  db.rpc=async()=>({data:{activation_id:'enroll',plan_code:'holistic_foundations_3_month',
    market_code:'CA',currency:'CAD',amount_cents:9900,billing_cadence:'monthly'}});
  const writes=[];
  let checkout;
  window.fetch=async url=>{
    if(url.endsWith('/staff-list'))return Response.json([]);
    if(url.endsWith('/staff-checkout-safety'))return Response.json({checkout});
    writes.push(url);
    return Response.json({});
  };
  await open('ra:contact-opened',{contact:{id:'one',state:'AB'}});
  for(const [safety,warning,disabled] of [[undefined,/Cannot verify/,true],['test',/TEST · No live funds/,false],['live',/LIVE .*Do not use for testing/,false]]){
    checkout=safety;
    el('payment-request-create').click();
    await settle();
    const form=window.document.querySelector('dialog.payment-request-dialog form');
    assert.match(form.querySelector('[data-checkout-safety]').textContent,warning);
    assert.equal(form.querySelector('[type=submit]').disabled,disabled);
    if (safety==='test') assert.match(form.querySelector('[type=submit]').textContent,/^TEST/);
    if(disabled)form.dispatchEvent(new window.Event('submit',{cancelable:true}));
    form.querySelector('[data-close]').click();
  }
  window.RVA_PUBLIC_CONFIG={paymentMode:'synthetic'};
  checkout='live';
  el('payment-request-create').click();
  await settle();
  const testForm=window.document.querySelector('dialog.payment-request-dialog form');
  assert.equal(testForm.querySelector('[type=submit]').disabled,true);
  assert.match(testForm.querySelector('[data-checkout-safety]').textContent,/Cannot verify/);
  assert.deepEqual(writes,[]);
});

test('Monthly Coaching Membership reaches a verified private setup link after review and assignment', async t => {
  const monthly = {id: 'plan', name: 'Monthly Coaching Membership', amount_cents: 9900, plan_key: 'rva_coaching_monthly',
    currency: 'CAD', billing_interval: 'monthly', interval_count: 1};
  const {window, el, open, writes} = fixture(t, 'portal-client-billing.js', {
    program_catalog: [], billing_plans: [monthly],
    client_memberships: [{id: 'membership', status: 'pending'}],
  });
  window.RVA_ENV = {paymentMode: 'synthetic', environment: 'staging', allowedOrigins: [window.location.origin]};
  window.RVA_PUBLIC_CONFIG = {managedBillingOnly: true};
  const send = window.fetch;
  window.fetch = async (url, init) => url.endsWith('/staff-checkout-safety') ?
    Response.json({checkout: 'test'}) : send(url, init);
  window.eval(read('portal-coaching-membership.js'));
  await open('ra:contact-opened', {contact: {id: 'contact', country: 'CA', state: 'ON'}});
  el('coaching-membership-create').click();
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.equal(el('client-billing-plan').value, monthly.id);
  assert.match(el('client-billing-form-status').textContent, /CAD \$99 per month selected/);
  assert.deepEqual(writes, [], 'only suggest the plan until Finance reviews it');
  el('client-billing-form').requestSubmit();
  await settle();
  assert.deepEqual(writes, [['/api/billing-subscriptions/staff-assign',
    {membership_id: 'membership', billing_plan_id: monthly.id}]]);
  const checkout = el('client-billing-actions').querySelector('a');
  assert.match(checkout.textContent, /^TEST .*Open checkout/);
  assert.equal(checkout.pathname, '/pay/subscription/');
  assert.equal(checkout.hash.length, 44);
  assert.equal(checkout.origin, window.location.origin);
});

test('coaching shortcut never overwrites an existing plan or infers a price from the display name', async t => {
  for (const assigned of [false, true]) {
    // Deliberately obsolete catalog entries must never be inferred as an approved price.
    const row = {id: 'other', name: 'Monthly Coaching Membership', amount_cents: 8900,
      currency: 'CAD', billing_interval: 'monthly', interval_count: 1};
    const {window, el, open, writes} = fixture(t, 'portal-client-billing.js', {
      billing_plans: [row, {...row, id:'plan', plan_key:'rva_coaching_monthly', amount_cents: assigned ? 9900 : 8900}],
      client_memberships: [{id: 'membership', status: 'pending'}],
      subscriptions: assigned ? [{contact_id: 'contact', membership_id: 'membership',
        billing_plan_id:'other', status: 'pending', can_assign:true}] : [],
    });
    window.RVA_ENV = {paymentMode:'synthetic', environment:'staging', allowedOrigins:[window.location.origin]};
    window.RVA_PUBLIC_CONFIG = {managedBillingOnly:true};
    window.eval(read('portal-coaching-membership.js'));
    await open('ra:contact-opened',{contact:{id:'contact', country:'CA', state:'ON'}});
    el('coaching-membership-create').click();
    assert.equal(el('client-billing-plan').value, assigned ? 'other' : '');
    assert.deepEqual(writes, []);
  }
});

test('recovery requires a matching fresh checkout check and keeps TEST beside the recovered link', async t => {
  const {window,el,open}=fixture(t,'portal-payment-requests.js',{});
  const list=el('payment-requests-list');
  const recovered='/pay/'+'p'.repeat(43);
  const writes=[];
  let mode='live', delayed;
  window.RVA_ENV={paymentMode:'synthetic'};
  window.fetch=async (url,opts)=>{
    if(url.endsWith('/staff-list'))return Response.json([{
      id:'request',product:'program_plan',currency:'CAD',provider_mode:'sandbox',status:'pending',paid_cents:0,
      description:'Synthetic enrollment',contract_total_cents:9900,
    }]);
    if(url.endsWith('/staff-checkout-safety'))return delayed||Response.json({checkout:mode});
    writes.push([url,JSON.parse(opts.body)]);
    return Response.json({url:recovered});
  };
  await open('ra:contact-opened',{contact:{id:'contact',state:'ON'}});
  const button=name=>Array.from(list.querySelectorAll('button')).find(item=>item.textContent===name);
  let late;
  delayed=new Promise(resolve=>{late=resolve;});
  button('TEST · Recover payment link').click();
  await settle();
  button('Cancel').click();
  delayed=undefined;
  for (mode of ['live',undefined,'test']){
    button('TEST · Recover payment link').click();
    assert.equal(button('Confirm recovery').disabled,true);
    await settle();
    assert.equal(button('Confirm recovery').disabled,mode!=='test');
    if(mode!=='test')button('Cancel').click();
  }
  late(Response.json({checkout:'live'}));
  await settle();
  assert.deepEqual(writes,[]);
  assert.match(list.querySelector('[data-checkout-safety]').textContent,/TEST · No live funds/);
  button('Confirm recovery').click();
  await settle();
  assert.deepEqual(writes,[['/api/payments/staff-create',{recover_request_id:'request'}]]);
  assert.equal(list.querySelector('a').getAttribute('href'),recovered);
  assert.match(list.querySelector('a').textContent,/^TEST/);
  assert.match(list.querySelector('[data-checkout-safety]').textContent,/TEST · No live funds/);
  window.document.dispatchEvent(new window.Event('ra:permissions-reset'));
  assert.equal(list.querySelector('a'),null);
});

test('period charges display the full billing interval in the staff list and payment link dialog', async t => {
  const {window,el,open}=fixture(t,'portal-payment-requests.js',{});
  window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  let current;
  window.RA_PORTAL.authClient.rpc=async()=>({data:current});
  window.fetch=async url=>{
    if(url.endsWith('/staff-checkout-safety'))return Response.json({checkout:'test'});
    assert.ok(url.endsWith('/staff-list'));
    return Response.json([{...current,product:'program_plan',plan:'monthly',contract_total_cents:null,
      monthly_amount_cents:current.amount_cents,paid_cents:0,status:'pending',provider_mode:'sandbox'}]);
  };
  for(const [quote,months] of [
    [{},3], [{billing_interval_months:1},3], [{billing_interval_months:'1'},3],
    [{billing_interval_months:3},3], [{billing_interval_months:'3'},3],
    [{billing_interval_months:'6'},6], [{enrollment_plan:{billing_interval_months:'12'}},12]
  ]){
    current={activation_id:'enroll',plan_code:'holistic_foundations_3_month',market_code:'CA',
      currency:'CAD',amount_cents:26700,billing_cadence:'monthly',...quote};
    await open('ra:contact-opened',{contact:{id:'one',state:'ON'}});
    const price=el('payment-requests-list').querySelector('.payment-request-summary p').textContent;
    assert.match(price,new RegExp('267[.,]00 every '+months+' months'));
    assert.doesNotMatch(price,/\/month|89[.,]00/);
    el('payment-request-create').click();
    await settle();
    const form=window.document.querySelector('dialog.payment-request-dialog form');
    assert.equal(form.elements.total.value,'267.00');
    assert.equal(form.elements.plan.value,'monthly');
    assert.equal(form.elements.plan.selectedOptions[0].textContent,'Recurring every '+months+' months');
    assert.equal(form.querySelector('[data-amount-label]').textContent,'Payment every '+months+' months');
    assert.match(form.querySelector('[data-gate]').textContent,new RegExp('billing every '+months+' months'));
    assert.doesNotMatch(form.textContent,/monthly/i);
    form.querySelector('[data-close]').click();
  }
});

test('staff request list distinguishes the three-month CAD prepayment from the renewal price', async t => {
  const {window,el,open}=fixture(t,'portal-payment-requests.js',{});
  const request={
    product:'program_plan',plan_code:'holistic_foundations_3_month',currency:'CAD',
    provider_mode:'sandbox',status:'pending',description:'Synthetic enrollment',paid_cents:0,
    contract_total_cents:null,monthly_amount_cents:9900,
    enrollment_payment_options:{prepaid:{initial_amount_cents:26700,prepaid_months:3}},
  };
  window.fetch=async url=>{
    assert.ok(url.endsWith('/staff-list'));
    return Response.json(['monthly','prepaid'].map(choice=>({...request,id:choice,enrollment_payment_option:choice})));
  };
  await open('ra:contact-opened',{contact:{id:'contact',state:'ON'}});
  const [monthly,prepaid]=el('payment-requests-list').querySelectorAll('.payment-request-summary p');
  assert.match(monthly.textContent,/99[.,]00\/month/);
  assert.doesNotMatch(monthly.textContent,/267/);
  assert.match(prepaid.textContent,/267[.,]00 up front for the first three months, then .*99[.,]00\/month/);
  assert.doesNotMatch(prepaid.textContent,/267[.,]00\/month/);
});
