'use strict';

const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { setImmediate: settle } = require('node:timers/promises');
const { test } = require('node:test');
const { JSDOM } = require('jsdom');

const read = file => readFileSync('portal/' + file, 'utf8');

function fixture(t, module, rows) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const writes = [], reads = new Map();
  const authClient = {
    auth: {},
    from(table) {
      return {
        data: rows[table],
        select(fields) { if (!reads.has(table)) reads.set(table, fields); this.fields = fields; return this; },
        neq(field, value) {
          assert.equal(this.fields, 'id,reference_number');
          assert.deepEqual([field, value], ['payment_method', 'integrated_processor']);
          this.data = this.data.filter(row => row[field] !== value);
          return this;
        },
        eq() { return this; }, order() { return this; }, limit() { return this; },
        or() { return this; }, maybeSingle() { return this; },
      };
    },
    async rpc(name, args) {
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
  };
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
    client_access: { membership_id: 'membership' },
    billing_plans: [{ id: 'plan', name: 'Monthly', billing_interval: 'monthly', amount_cents: 8900, currency: 'CAD' }],
    client_memberships: { id: 'membership' },
    membership_subscriptions: { billing_plan_id: 'plan', status: 'active', provider_customer_id: 'private-id' },
  });
  await open('ra:contact-opened', { contact: { id: 'contact' }, contactId: 'contact' });
  el('client-billing-manage').click();
  const form = el('client-billing-form');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.doesNotMatch(form.outerHTML, /provider|gateway|customer-id|subscription-id|private-id/i);
  assert.equal(reads.get('membership_subscriptions'), 'billing_plan_id,status,started_at,next_charge_at,commitment_ends_at');
  assert.equal(el('client-billing-plan').value, 'plan');
  assert.equal(el('client-billing-subscription-status').value, 'active');
  el('client-billing-subscription-status').value = 'paused';
  form.insertAdjacentHTML('beforeend', '<input id="client-billing-provider" name="p_provider" value="other">');
  form.requestSubmit();
  await settle();
  assert.deepEqual(writes, [['create_membership_subscription', {
    p_membership_id: 'membership', p_billing_plan_id: 'plan', p_status: 'paused',
    p_started_at: null, p_next_charge_at: null,
  }]]);
  window.RA_PORTAL.hasPermission = () => false;
  form.requestSubmit();
  assert.equal(writes.length, 1);
});

test('manual receipts keep cash and waiver support without offering or sending a provider', async t => {
  const { window, el, reads, writes, open } = fixture(t, 'portal-overrides.js', {
    journey_enrollment_activations: { id: 'activation', currency: 'CAD', amount_cents: 8900 },
    payment_records: [
      { id: 'gateway', status: 'recorded', payment_method: 'integrated_processor', reference_number: 'private-id' },
      { id: 'manual', status: 'recorded', payment_method: 'cash', reference_number: 'receipt-1' },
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
  for (const table of ['payment_records', 'journey_enrollment_activations']) {
    assert.doesNotMatch(reads.get(table), /\*|provider|merchant_route|reference/);
  }
  const history = el('override-payment-history');
  assert.match(history.textContent, /Integrated Processor/);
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
  assert.equal(body.amount_cents, 8900);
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

test('empty plan list has a setup action and cannot submit a phantom subscription', async t => {
  const {el,open,writes,window}=fixture(t,'portal-client-billing.js',{...billingRows(),billing_plans:[],membership_subscriptions:null});
  let setup=0;
  el('billing-new-plan').onclick=()=>setup++;
  await open('ra:contact-opened',{contact:{id:'client'}});
  el('client-billing-manage').click();
  const form=el('client-billing-form');
  assert.match(form.textContent,/No active plans/);
  assert.ok(el('client-billing-plan').disabled);
  assert.ok(form.querySelector('[type=submit]').disabled);
  form.dispatchEvent(new window.Event('submit',{cancelable:true}));
  const add=[...form.querySelectorAll('button')].find(button=>button.textContent==='New Billing Plan');
  add.click();
  assert.equal(setup,1);
  assert.equal(writes.length,0);
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'),'true');
});

test('billing summary is separate from the membership header and verifies persisted changes', async t => {
  const rows=billingRows();
  const {el,open,writes,window}=fixture(t,'portal-client-billing.js',rows);
  el('client-billing-summary').textContent='Header';
  await open('ra:contact-opened',{contact:{id:'client'}});
  assert.equal(el('client-billing-summary').textContent,'Header');
  assert.match(el('client-subscription-summary').textContent,/Monthly/);
  el('client-billing-manage').click();
  assert.ok(el('client-billing-start').readOnly);
  const form=el('client-billing-form');
  el('client-billing-subscription-status').value='paused';
  form.requestSubmit();
  form.dispatchEvent(new window.Event('submit',{cancelable:true}));
  await settle();
  assert.equal(writes.length,1);
  assert.equal(writes[0][1].p_started_at,'2026-01-01T12:00:56Z');
  assert.match(el('client-billing-status').textContent,/could not be verified/);
  el('client-billing-manage').click();
  el('client-billing-subscription-status').value='paused';
  rows.membership_subscriptions.status='paused';
  form.requestSubmit();
  await settle();
  assert.match(el('client-billing-status').textContent,/record saved/);
  await open('ra:identity-reset');
  assert.equal(el('client-subscription-summary').textContent,'');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'),'true');
});

test('a late subscription read cannot replace the selected record or repopulate after reset', async t => {
  const rows=billingRows();
  const {el,open,window}=fixture(t,'portal-client-billing.js',rows);
  const db=window.RA_PORTAL.authClient;
  const original=db.from;
  let resolve;
  const pending=new Promise(r=>resolve=r);
  db.from=table=>{
    const query=original(table);
    if(table==='client_access')query.maybeSingle=()=>pending;
    return query;
  };
  await open('ra:contact-opened',{contact:{id:'one'}});
  db.from=original;
  rows.client_access=null;
  await open('ra:contact-opened',{contact:{id:'two'}});
  resolve({data:{membership_id:'primary'}});
  await settle();
  assert.ok(el('client-billing-section').classList.contains('hidden'));
  assert.equal(el('client-subscription-summary').textContent,'');
});

test('ledger distinguishes a failed attempt from a completed void and locks competing actions', async t => {
  const {el,open,window}=fixture(t,'portal-invoices.js',{});
  window.RA_PORTAL.authClient.auth={getSession:async()=>({data:{session:{access_token:'fixture'}}})};
  window.confirm=()=>true;
  const invoice={id:'invoice',sent_at:'2026-01-01',description:'Invoice',currency:'CAD',total_cents:100,
    ledger_paid_cents:100,attempt_id:'payment',status:'paid',reversal_status:'failed'};
  const calls=[];
  let resolve;
  const pending=new Promise(r=>resolve=r);
  window.fetch=async(url,request)=>{
    if(url.endsWith('/staff-invoice-list'))return Response.json([invoice]);
    calls.push(JSON.parse(request.body).purpose);
    return pending;
  };
  await open('ra:contact-opened',{contact:{id:'one'}});
  const list=el('invoices-list');
  assert.match(list.textContent,/attempt failed in this ledger/);
  assert.doesNotMatch(list.textContent,/Reversal declined|Voided/);
  const [refund,voidPayment]=list.querySelectorAll('button');
  voidPayment.click();
  refund.click();
  await settle();
  assert.deepEqual(calls,['void']);
  invoice.status='voided';
  invoice.ledger_paid_cents=0;
  resolve(Response.json({status:'succeeded'}));
  await settle();
  assert.match(list.textContent,/Voided/);
  assert.doesNotMatch(list.textContent,/failed|declined/i);
  assert.equal(list.querySelectorAll('button').length,0);
});

test('a payment link needs a current safety result and labels test and live checkouts separately', async t => {
  const {el,open,window}=fixture(t,'portal-payment-requests.js',{});
  window.HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
  const db=window.RA_PORTAL.authClient;
  db.auth={getSession:async()=>({data:{session:{access_token:'fixture'}}})};
  db.rpc=async()=>({data:{activation_id:'enroll',plan_code:'holistic_foundations_3_month',
    market_code:'CA',currency:'CAD',amount_cents:8900,billing_cadence:'monthly'}});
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
    if(disabled)form.dispatchEvent(new window.Event('submit',{cancelable:true}));
    form.querySelector('[data-close]').click();
  }
  assert.deepEqual(writes,[]);
});
