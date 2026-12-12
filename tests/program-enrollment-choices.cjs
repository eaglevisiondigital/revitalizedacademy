'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(setImmediate);
const optionsRpc = 'production_client_plan_options';
const stateRpc = 'production_client_enrollment_state';
const saveRpc = 'save_production_client_plan_intent';
const overrideRpc = 'set_program_plan_eligibility_override';
const hf = 'holistic-foundations';
const monthly = 'holistic_foundations_3_month';
const annual = 'holistic_foundations_annual_established';

function drawer(t) {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const doc = window.document;
  const el = id => doc.getElementById('lifecycle-' + id);
  const emit = (name, detail) => doc.dispatchEvent(new window.CustomEvent(name, {detail}));
  const programs = [
    [hf, 'Holistic Foundations'], ['cohort', 'Vitality Accelerator Cohort'], ['accelerator', 'Vitality Accelerator'],
    ['six', '6-Month Intensive'], ['twelve', '12-Month Intensive']
  ].map(([program_code, name]) => ({program_code, name}));
  const approved = [
    ['holistic_foundations_monthly_flex', 'Holistic Foundations Monthly Flex', 10000, 1],
    [monthly, 'Holistic Foundations 3-Month Commitment', 8900, 3],
    [annual, 'Established Member Annual', 94800, 12]
  ].map(([plan_code, display_name, amount_cents, months]) => ({
    program_code: hf, plan_code, display_name, amount_cents, currency: 'CAD',
    billing_cadence: months === 12 ? 'annual' : 'monthly', minimum_commitment_months: months,
    minimum_contract_amount_cents: months === 3 ? 26700 : null,
    eligibility: months === 12 ? {eligible: false, reason: 'Six qualifying months required'} : {eligible: true}
  }));
  const catalog = programs.slice(1).map(({program_code, name}, i) => ({
    program_code, plan_code: 'catalog:' + program_code + (i < 2 ? ':one_time' : ':coach'),
    display_name: name + (i < 2 ? ' — One time' : ' — Price discussed with coach'),
    catalog_cents: [100000, 200000][i] ?? null, duration_days: i < 2 ? 40 : null,
    minimum_commitment_months: [null, null, 6, 12][i], catalog_only: true, eligibility: {eligible: true}
  }));
  const options = {market_code: 'CA', programs, plans: [...approved, ...catalog]};
  const record = {enrollment_created: false};
  const calls = [], payments = [], denied = new Set();
  const replies = {
    [optionsRpc]: () => ({data: options}),
    [stateRpc]: () => ({data: record}),
    [saveRpc]: ({p_plan_code}) => {
      const plan = options.plans.find(p => p.plan_code === p_plan_code);
      Object.assign(record, {
        enrollment_created: true, activation_id: 'TEST activation', enrollment_plan: structuredClone(plan),
        program_code: plan.program_code, program_name: programs.find(p => p.program_code === plan.program_code).name,
        plan_code: plan.catalog_only ? null : plan.plan_code, billing_cadence: plan.billing_cadence,
        commitment_months: plan.minimum_commitment_months, amount_cents: plan.amount_cents, currency: 'CAD',
        market_code: 'CA', agreement_mapping_ready: !plan.catalog_only, agreement_status: 'not_sent'
      });
      return {data: record};
    }
  };
  const open = async (id = 'TEST client') => {
    emit('ra:contact-opened', {contactId: id, contact: {id}});
    await tick();
  };
  window.RA_PORTAL = {
    currentStaffRole: () => 'owner', currentUserId: () => 'TEST Owner',
    hasPermission: key => !denied.has(key), openContact: open,
    authClient: {auth: {onAuthStateChange() {}}, async rpc(name, args) {
      calls.push({name, ...args});
      return structuredClone(await replies[name](args));
    }}
  };
  doc.addEventListener('ra:lifecycle-payment-requested', event => payments.push({...event.detail}));
  window.eval(readFileSync('portal/portal-client-lifecycle.js', 'utf8'));
  function select(id, value) {
    el(id).value = value;
    el(id).dispatchEvent(new window.Event('change'));
  }
  return {options, record, denied, replies, payments, open, select, emit, el,
    calls: name => calls.filter(call => call.name === name),
    summary: () => Object.fromEntries([...el('state').querySelectorAll('div')].map(row =>
      [row.querySelector('dt').textContent, row.querySelector('dd').textContent]))};
}

test('Unknown country blocks plan selection, then an inline CRM update reloads the three approved names', async t => {
  const {open, replies, options, el, select, calls} = drawer(t);
  replies[optionsRpc] = () => ({data: {country_required: true, programs: options.programs, plans: []}});
  replies.set_enrollment_country = () => {
    replies[optionsRpc] = () => ({data: options});
    return {data: null};
  };
  await open();
  el('choose-program').click();
  assert.equal(el('country-step').hidden, false);
  assert.equal(el('choices').hidden, true);
  assert.equal(el('save-enrollment').disabled, true);
  el('save-country').click();
  assert.match(el('status').textContent, /Canada.*United States.*United Kingdom/);
  select('client-country', 'CA');
  el('save-country').click();
  await tick();
  assert.deepEqual(calls('set_enrollment_country'), [{name: 'set_enrollment_country', p_contact_id: 'TEST client', p_country: 'CA'}]);
  assert.equal(el('choices').hidden, false);
  assert.equal(el('country-step').hidden, true);
  assert.equal(el('program').options.length, 5);
  assert.deepEqual([...el('plan').options].slice(1).map(o => o.text.split(' · ')[0]), [
    'Holistic Foundations Monthly Flex', 'Holistic Foundations 3-Month Commitment', 'Established Member Annual'
  ]);
  assert.equal(calls(saveRpc).length, 0);
});

test('Missing CRM or finance permission leaves country correction or the whole enrollment action unavailable', async t => {
  const {open, denied, options, el, calls} = drawer(t);
  Object.assign(options, {country_required: true, plans: []});
  denied.add('crm.manage');
  await open();
  el('choose-program').click();
  assert.match(el('country-note').textContent, /Manage People & CRM.*Canada.*United States.*United Kingdom/);
  assert.equal(el('client-country').disabled, true);
  assert.equal(el('save-country').disabled, true);
  denied.add('finance.manage');
  await open();
  assert.equal(el('choose-program').closest('section').hidden, true);
  assert.equal(calls(optionsRpc).length, 1);
});

test('Program changes clear stale choices and all four catalog programs save and reopen without billing actions', async t => {
  const {open, el, select, calls, options, summary, payments} = drawer(t);
  await open();
  el('choose-program').click();
  select('plan', monthly);
  for (const plan of options.plans.slice(3)) {
    select('program', plan.program_code);
    assert.equal(el('plan').value, '');
    assert.equal(el('save-enrollment').disabled, true);
    assert.deepEqual([...el('plan').options].map(o => o.value), ['', plan.plan_code]);
    const count = calls(saveRpc).length;
    el('plan').add(el('plan').options[0].cloneNode(true));
    el('plan').options[2].value = monthly;
    select('plan', monthly);
    el('enrollment-form').requestSubmit();
    assert.equal(calls(saveRpc).length, count);
    select('plan', plan.plan_code);
    assert.match(el('plan-detail').textContent, /Catalog assignment only/);
    el('save-enrollment').click();
    await tick();
    assert.deepEqual(calls(saveRpc).at(-1), {name: saveRpc, p_contact_id: 'TEST client', p_plan_code: plan.plan_code});
    assert.equal(summary().Plan, plan.display_name);
    assert.equal(summary().Billing, plan.catalog_cents ? '$' + (plan.catalog_cents / 100).toFixed(2) : 'Price discussed with coach');
    assert.equal(summary().Payment, 'Not configured');
    assert.equal(el('prepare-agreement').disabled, true);
    assert.equal(el('request-payment').disabled, true);
    el('choose-program').click();
    assert.equal(el('program').value, plan.program_code);
    assert.equal(el('plan').value, plan.plan_code);
  }
  assert.equal(calls(stateRpc).length, 5);
  assert.equal(payments.length, 0);
});

test('The approved plan snapshot survives reload and payment requires the signed, unpaid activation', async t => {
  const {open, select, record, el, summary, emit, payments, calls} = drawer(t);
  await open();
  el('choose-program').click();
  select('plan', monthly);
  assert.match(el('plan-detail').textContent, /267\.00 minimum/);
  el('save-enrollment').click();
  await tick();
  assert.deepEqual(calls(saveRpc), [{name: saveRpc, p_contact_id: 'TEST client', p_plan_code: monthly}]);
  assert.equal(summary().Plan, 'Holistic Foundations 3-Month Commitment');
  assert.match(summary().Billing, /89\.00\/month.*3-month minimum/);
  assert.equal(el('request-payment').disabled, true);
  record.agreement_status = 'signed';
  emit('ra:lifecycle-agreement-updated');
  await tick();
  el('request-payment').click();
  assert.deepEqual(payments, [{contactId: 'TEST client', activationId: 'TEST activation'}]);
  record.payment_satisfied = true;
  emit('ra:lifecycle-agreement-updated');
  await tick();
  assert.equal(el('request-payment').disabled, true);
});

test('A partial annual override reason cannot block another plan or carry over to a different program', async t => {
  const {open, el, select, calls} = drawer(t);
  await open();
  el('choose-program').click();
  assert.equal(el('override-reason').disabled, false);
  el('override-reason').value = 'short';
  select('plan', monthly);
  assert.equal(el('override-reason').willValidate, false);
  select('program', 'cohort');
  assert.equal(el('override-reason').value, '');
  select('plan', 'catalog:cohort:one_time');
  el('save-enrollment').click();
  await tick();
  assert.equal(calls(saveRpc).length, 1);
  assert.equal(calls(overrideRpc).length, 0);
});

test('Annual eligibility cannot be bypassed by selecting the disabled option and a qualified annual plan bills once', async t => {
  const {open, el, select, calls, options, summary, replies} = drawer(t);
  await open();
  el('choose-program').click();
  assert.equal(el('plan').options[3].disabled, true);
  assert.equal(el('annual-override').hidden, false);
  select('plan', annual);
  el('enrollment-form').requestSubmit();
  assert.equal(calls(saveRpc).length, 0);
  el('override-reason').value = 'short';
  el('override-save').click();
  assert.equal(calls(overrideRpc).length, 0);
  replies[overrideRpc] = () => {
    options.plans[2].eligibility = {eligible: true};
    return {data: true};
  };
  el('override-reason').value = 'TEST approved eligibility';
  el('override-save').click();
  await tick();
  assert.equal(calls(overrideRpc)[0].p_plan_code, annual);
  assert.equal(el('plan').options[3].disabled, false);
  select('plan', annual);
  el('save-enrollment').click();
  await tick();
  assert.match(summary().Billing, /948\.00\/year.*one payment/);
  assert.doesNotMatch(summary().Billing, /month/);
});

test('Missing market prices and failed catalog reloads leave no stale save or payment action', async t => {
  const {open, el, options, record, emit, replies} = drawer(t);
  options.plans = [];
  await open();
  el('choose-program').click();
  assert.match(el('plan-detail').textContent, /No approved price/);
  assert.equal(el('plan').disabled, true);
  assert.equal(el('save-enrollment').disabled, true);
  Object.assign(record, {enrollment_created: true, agreement_mapping_ready: true, agreement_status: 'signed', activation_id: 'TEST'});
  await open();
  assert.equal(el('request-payment').disabled, false);
  replies[optionsRpc] = () => ({error: {message: 'TEST unavailable'}});
  emit('ra:program-catalog-changed');
  await tick();
  assert.match(el('status').textContent, /TEST unavailable/);
  for (const id of ['choose-program', 'prepare-agreement', 'request-payment', 'save-enrollment']) assert.equal(el(id).disabled, true);
  assert.equal(el('state').textContent, '');
});

test('Missing eligibility cannot be submitted even with keyboard form submission', async t => {
  const {open, el, select, options, calls} = drawer(t);
  delete options.plans[1].eligibility;
  await open();
  el('choose-program').click();
  select('plan', monthly);
  assert.equal(el('save-enrollment').disabled, true);
  el('enrollment-form').requestSubmit();
  assert.equal(calls(saveRpc).length, 0);
});

test('Pending saves lock choices, reject duplicate submissions and never acknowledge the wrong plan', async t => {
  const {open, el, select, calls, replies, summary} = drawer(t);
  let finish;
  replies[saveRpc] = () => new Promise(resolve => { finish = resolve; });
  await open();
  el('choose-program').click();
  select('plan', monthly);
  el('save-enrollment').click();
  el('enrollment-form').requestSubmit();
  assert.equal(calls(saveRpc).length, 1);
  assert.equal(el('program').disabled, true);
  assert.equal(el('plan').disabled, true);
  finish({data: {enrollment_created: true, plan_code: annual}});
  await tick();
  assert.match(el('status').textContent, /not confirmed/);
  assert.equal(el('save-enrollment').disabled, false);
  assert.equal(el('plan').value, monthly);
  assert.equal(summary().Enrollment, 'Not started');
  assert.equal(calls(stateRpc).length, 1);
  replies[saveRpc] = () => ({error: {message: 'Issued or active enrollment terms are locked'}});
  el('save-enrollment').click();
  await tick();
  assert.match(el('status').textContent, /locked/);
  assert.equal(el('enrollment-form').hidden, false);
  assert.equal(el('request-payment').disabled, true);
});

test('A delayed annual override error stays with the original TEST contact', async t => {
  const {open, el, replies} = drawer(t);
  let finish;
  replies[overrideRpc] = () => new Promise(resolve => { finish = resolve; });
  await open();
  el('choose-program').click();
  el('override-reason').value = 'TEST approved eligibility';
  el('override-save').click();
  await open('TEST other');
  finish({error: {message: 'Old TEST error'}});
  await tick();
  assert.equal(el('status').textContent, '');
});
