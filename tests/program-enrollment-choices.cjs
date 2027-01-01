'use strict';

const {test} = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(setImmediate);
const optionsRpc = 'production_client_plan_options';
const previewRpc = 'preview_enrollment_plans';
const stateRpc = 'production_client_enrollment_state';
const saveRpc = 'save_production_client_plan_intent';
const overrideRpc = 'set_program_plan_eligibility_override';
const hf = 'holistic-foundations';
const monthly = 'holistic_foundations_monthly_99';
const annual = 'holistic_foundations_annual_established';

function drawer(t) {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts: 'outside-only'});
  t.after(() => window.close());
  const doc = window.document;
  const el = id => doc.getElementById('lifecycle-' + id);
  const emit = (name, detail) => doc.dispatchEvent(new window.CustomEvent(name, {detail}));
  const programs = [
    [hf, 'Holistic Foundations'], ['cohort', 'Vitality Accelerator Cohort'], ['accelerator', 'Vitality Accelerator'],
    ['six', '6-Month Wellness Intensive'], ['twelve', '12-Month Total Wellness Intensive']
  ].map(([program_code, name]) => ({program_code, name}));
  const approved = [
    [monthly, 'Holistic Foundations Monthly', 9900, 3],
    ['holistic_foundations_3_month', 'Holistic Foundations 3-Month Commitment', 26700, 3],
    [annual, 'Established Member Annual', 94800, 12]
  ].map(([plan_code, display_name, amount_cents, months]) => ({
    program_code: hf, plan_code, display_name, amount_cents, currency: 'CAD', checkout_state: 'sandbox_ready',
    billing_cadence: months === 12 ? 'annual' : 'monthly', minimum_commitment_months: months,
    minimum_contract_amount_cents: plan_code === monthly ? 29700 : null,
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
    [previewRpc]: ({p_country}) => ({data: {...options, country_required: true, market_code: p_country}}),
    [stateRpc]: () => ({data: record}),
    [saveRpc]: ({p_plan_code}) => {
      const plan = options.plans.find(p => p.plan_code === p_plan_code);
      Object.assign(record, {
        enrollment_created: true, activation_id: 'TEST activation', enrollment_plan: structuredClone(plan),
        program_code: plan.program_code, program_name: programs.find(p => p.program_code === plan.program_code).name,
        plan_code: plan.catalog_only ? null : plan.plan_code, billing_cadence: plan.billing_cadence,
        billing_interval_months: plan.billing_interval_months,
        commitment_months: plan.minimum_commitment_months, amount_cents: plan.amount_cents, currency: plan.currency || 'CAD',
        market_code: options.market_code, agreement_mapping_ready: !plan.catalog_only, agreement_status: 'not_sent'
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
  window.eval(readFileSync('js/foundations-pricing.js', 'utf8'));
  window.eval(readFileSync('portal/portal-client-lifecycle.js', 'utf8'));
  function select(id, value) {
    el(id).value = value;
    el(id).dispatchEvent(new window.Event('change', {bubbles: true}));
  }
  return {options, record, denied, replies, payments, open, select, emit, el,
    calls: name => calls.filter(call => call.name === name),
    summary: () => Object.fromEntries([...el('state').querySelectorAll('div')].map(row =>
      [row.querySelector('dt').textContent, row.querySelector('dd').textContent]))};
}

test('Signed Intensive opens only its signing invoice and displays the outstanding obligation after credit', async t => {
  const {record,open,el,payments,summary}=drawer(t);
  Object.assign(record,{program_code:'total-wellness-12',activation_id:'TEST',agreement_status:'signed',
    currency:'USD',amount_cents:3000000,enrollment_created:true,agreement_mapping_ready:true,
    payment_status:'pending',enrollment_plan:{catalog_only:true,catalog_cents:3000000,currency:'USD'}});
  let opened;
  el('request-payment').ownerDocument.addEventListener('ra:lifecycle-invoice-requested',e=>{opened=e.detail;});
  await open();
  el('request-payment').click();
  assert.equal(opened.activationId,'TEST');
  assert.equal(payments.length,0);
  Object.assign(record,{signing_credit_cents:1000000,signing_payment_state:'partially_paid',
    payment_satisfied:true,payment_status:'partially_paid',balance_cents:2000000});
  await open();
  assert.match(summary().Payment,/10,000.*20,000.*still owed/);
  assert.equal(el('request-payment').disabled,true);
});

test('Country selection previews the catalog without changing the client, assigning a plan or granting annual eligibility', async t => {
  const {open, replies, options, el, select, calls, summary} = drawer(t);
  replies[optionsRpc] = () => ({data: {country_required: true, programs: options.programs, plans: []}});
  await open();
  el('choose-program').click();
  assert.equal(el('country-step').hidden, false);
  assert.equal(el('choices').hidden, true);
  assert.equal(el('save-enrollment').disabled, true);
  el('save-country').click();
  assert.match(el('status').textContent, /Canada.*United States.*United Kingdom/);
  select('client-country', 'CA');
  await tick();
  assert.deepEqual(calls(previewRpc), [{name: previewRpc, p_contact_id: 'TEST client', p_country: 'CA'}]);
  assert.equal(el('country-note').textContent, 'Preview only. Save Country to assign a plan.');
  assert.equal(el('choices').hidden, false);
  assert.equal(el('country-step').hidden, false);
  assert.equal(el('program').options.length, 6);
  assert.equal(el('program').value, '');
  select('program', hf);
  assert.equal(el('plan').options[1].text, 'CAD 99.00/month · 3-month minimum');
  assert.equal(el('plan').options[2].text, 'CAD 267.00 for 3 months paid up front');
  assert.match(el('plan').options[3].text, /Established Member Annual/);
  assert.equal(el('plan').options[3].disabled, true);
  assert.equal(el('annual-override').hidden, true);
  assert.equal(el('override-save').disabled, true);
  el('override-reason').value = 'TEST eligibility';
  el('override-save').click();
  select('plan', monthly);
  assert.match(el('plan-detail').textContent, /99\.00\/month · 3-month minimum/);
  assert.doesNotMatch(el('plan-detail').textContent, /Save the enrollment/);
  assert.equal(el('save-enrollment').disabled, true);
  el('enrollment-form').requestSubmit();
  select('program', 'cohort');
  select('plan', 'catalog:cohort:one_time');
  assert.match(el('plan-detail').textContent, /40 days/);
  assert.equal(el('save-enrollment').disabled, true);
  el('enrollment-form').requestSubmit();
  assert.equal(summary().Market, 'Set client country');
  assert.equal(summary().Enrollment, 'Not started');
  assert.equal(calls('set_enrollment_country').length, 0);
  assert.equal(calls(overrideRpc).length, 0);
  assert.equal(calls(saveRpc).length, 0);
});

test('Explicit Save Country reloads eligible choices and rechecks the selected preview against the saved market', async t => {
  const {open, replies, options, el, select, calls} = drawer(t);
  replies[optionsRpc] = () => ({data: {country_required: true, programs: options.programs, plans: []}});
  replies.set_enrollment_country = () => {
    replies[optionsRpc] = () => ({data: options});
    return {data: null};
  };
  await open();
  el('choose-program').click();
  select('client-country', 'CA');
  await tick();
  select('program', 'cohort');
  select('plan', 'catalog:cohort:one_time');
  options.plans[3].catalog_cents = 123400;
  el('save-country').click();
  await tick();
  assert.deepEqual(calls('set_enrollment_country'), [{name: 'set_enrollment_country', p_contact_id: 'TEST client', p_country: 'CA'}]);
  assert.equal(calls(optionsRpc).length, 2);
  assert.equal(el('country-step').hidden, true);
  assert.equal(el('program').value, 'cohort');
  assert.equal(el('plan').value, 'catalog:cohort:one_time');
  assert.match(el('plan-detail').textContent, /1234\.00/);
  assert.match(el('plan-detail').textContent, /Enrollment blocked for CAD/);
  assert.equal(el('save-enrollment').disabled, true);
  assert.equal(calls(saveRpc).length, 0);
});

test('Late, failed, cleared and mismatched country previews cannot reveal stale prices', async t => {
  const {open, replies, options, el, select, calls} = drawer(t);
  const pending = [];
  replies[optionsRpc] = () => ({data: {country_required: true, programs: options.programs, plans: []}});
  replies[previewRpc] = () => new Promise(resolve => pending.push(resolve));
  const canadian = {data: {...options, country_required: true}};
  await open();
  el('choose-program').click();
  for(const country of ['CA','US','CA'])select('client-country', country);
  pending[0](canadian);
  await tick();
  assert.equal(el('choices').hidden, true);
  pending[2](canadian);
  await tick();
  pending[1]({error: {message: 'TEST stale error'}});
  await tick();
  assert.equal(el('status').textContent, '');
  select('program', hf);
  assert.equal(el('plan').options.length, 4);
  select('client-country', 'GB');
  assert.equal(el('choices').hidden, true);
  assert.equal(el('plan').options.length, 1);
  pending[3](canadian);
  await tick();
  assert.match(el('status').textContent, /preview unavailable/i);
  assert.equal(el('choices').hidden, true);
  select('client-country', 'US');
  pending[4]({error: {message: 'TEST preview failed'}});
  await tick();
  assert.equal(el('status').textContent, 'TEST preview failed');
  assert.equal(el('plan').options.length, 1);
  select('client-country', 'CA');
  select('client-country', '');
  pending[5](canadian);
  await tick();
  assert.equal(el('choices').hidden, true);
  select('client-country', 'CA');
  await open('TEST other');
  pending[6](canadian);
  await tick();
  assert.equal(el('choices').hidden, true);
  assert.equal(calls('set_enrollment_country').length, 0);
  assert.equal(calls(saveRpc).length, 0);
});

test('Missing CRM or finance permission leaves country correction or the whole enrollment action unavailable', async t => {
  const {open, denied, options, el, calls, select} = drawer(t);
  Object.assign(options, {country_required: true, plans: []});
  denied.add('crm.manage');
  await open();
  el('choose-program').click();
  assert.match(el('country-note').textContent, /Manage People & CRM.*Canada.*United States.*United Kingdom/);
  assert.equal(el('client-country').disabled, true);
  assert.equal(el('save-country').disabled, true);
  select('client-country', 'CA');
  assert.equal(calls(previewRpc).length, 0);
  denied.add('finance.manage');
  await open();
  assert.equal(el('choose-program').closest('section').hidden, true);
  assert.equal(calls(optionsRpc).length, 1);
});

test('Program changes clear stale choices and block all four unpriced or unqualified catalog assignments', async t => {
  const {open, el, select, calls, options, summary, payments} = drawer(t);
  await open();
  el('choose-program').click();
  select('program', hf);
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
    assert.match(el('plan-detail').textContent, /Enrollment blocked for CAD/);
    assert.equal(el('save-enrollment').disabled, true);
    el('enrollment-form').requestSubmit();
    await tick();
    assert.equal(calls(saveRpc).length, 0);
    assert.equal(summary().Enrollment, 'Not started');
    assert.equal(el('prepare-agreement').disabled, true);
    assert.equal(el('request-payment').disabled, true);
  }
  assert.equal(calls(stateRpc).length, 1);
  assert.equal(payments.length, 0);
});

test('The approved plan snapshot survives reload and payment requires the signed, unpaid activation', async t => {
  const {open, select, record, el, summary, emit, payments, calls} = drawer(t);
  await open();
  el('choose-program').click();
  select('program', hf);
  select('plan', monthly);
  assert.match(el('plan-detail').textContent, /99\.00\/month · 3-month minimum/);
  el('save-enrollment').click();
  await tick();
  assert.deepEqual(calls(saveRpc), [{name: saveRpc, p_contact_id: 'TEST client', p_plan_code: monthly}]);
  assert.equal(summary().Plan, 'Monthly');
  assert.equal(summary().Billing, 'CAD 99.00/month · 3-month minimum');
  assert.equal(el('request-payment').disabled, true);
  assert.match(el('next').textContent, /Prepare the agreement/);
  record.agreement_status = 'sent';
  emit('ra:lifecycle-agreement-updated');
  await tick();
  assert.match(el('next').textContent, /review and sign the agreement at login/);
  assert.equal(el('request-payment').disabled, true);
  record.agreement_status = 'signed';
  emit('ra:lifecycle-agreement-updated');
  await tick();
  el('request-payment').click();
  assert.deepEqual(payments, [{contactId: 'TEST client', activationId: 'TEST activation'}]);
  record.agreement_status = 'waived';
  emit('ra:lifecycle-agreement-updated');
  await tick();
  assert.equal(el('request-payment').disabled, false);
  record.payment_satisfied = true;
  emit('ra:lifecycle-agreement-updated');
  await tick();
  assert.equal(el('request-payment').disabled, true);
});

for (const currency of ['CAD','USD']) test(currency + ' Foundations picker, details and saved summary use the selected charge and term', async t => {
  const {open, options, record, select, el, summary, calls} = drawer(t);
  const tiers = [
    [monthly, 1, 9900, '99.00/month · 3-month minimum'],
    ['holistic_foundations_3_month', 3, 26700, '267.00 for 3 months paid up front'],
    ['holistic_foundations_6_month', 6, 47400, '474.00 for 6 months'],
    ['holistic_foundations_annual', 12, 82800, '828.00 for 12 months']
  ];
  options.market_code = currency === 'CAD' ? 'CA' : 'US';
  options.plans = [...tiers].reverse().map(([plan_code, months, amount_cents]) => ({
    program_code: hf, plan_code, amount_cents, currency, checkout_state: 'live_ready', eligibility: {eligible: true},
    billing_cadence: 'monthly', billing_interval_months: months,
    display_name: '$89/month', description: '$267/month or $20/week'
  }));
  await open();
  for (const [code, months, , wording] of tiers) {
    const charge = currency + ' ' + wording;
    el('choose-program').click();
    select('program', hf);
    select('plan', code);
    assert.deepEqual([...el('plan').options].slice(1).map(option => option.value), tiers.map(([code]) => code));
    assert.equal(el('plan').selectedOptions[0].text, charge);
    assert.equal(el('plan-detail').querySelector('strong').textContent, charge);
    assert.doesNotMatch(el('plan-detail').textContent, /89\/month|267\/month|week/);
    el('save-enrollment').click();
    await tick();
    assert.equal(summary().Plan, months === 1 ? 'Monthly' : months + ' months');
    assert.equal(summary().Billing, charge);
    assert.deepEqual(calls(saveRpc).at(-1), {name: saveRpc, p_contact_id: 'TEST client', p_plan_code: code});
    // Previously saved records may carry the interval only in the activation or only in its snapshot.
    if (months === 3) delete record.enrollment_plan;
    else delete record.billing_interval_months;
    if (months === 6) delete record.amount_cents;
    await open();
    assert.equal(summary().Billing, charge);
  }
});

test('Legacy and weekly catalog terms require review and are never repriced using the current offer', async t => {
  const {open, options, record, select, el, summary} = drawer(t);
  const legacy = {...options.plans[1], amount_cents: 8900, display_name: '$89/month', description: 'Then $89/month'};
  const weekly = {program_code: hf, plan_code: 'catalog:holistic-foundations:weekly', catalog_only: true,
    billing_cadence: 'weekly', catalog_cents: 2000, display_name: '$20/week', eligibility: {eligible: true}};
  options.plans = [legacy, weekly];
  await open();
  for (const plan of options.plans) {
    el('choose-program').click();
    select('program', hf);
    select('plan', plan.plan_code);
    assert.match(el('plan-detail').textContent, /Review the recorded terms/);
    assert.doesNotMatch(el('plan').textContent + el('plan-detail').textContent, /89|week|267|99\.00/);
    el('save-enrollment').click();
    await tick();
    assert.match(summary().Billing, /Review the recorded terms/);
    assert.doesNotMatch(summary().Plan + summary().Billing, /89|week|267|99\.00/);
  }
  Object.assign(record, {plan_code: legacy.plan_code, amount_cents: 8900, enrollment_plan: legacy});
  options.plans = [{...legacy, amount_cents: 26700}];
  await open();
  assert.match(summary().Billing, /Review the recorded terms/);
  assert.doesNotMatch(summary().Billing, /267|89/);
});

test('A partial annual override reason cannot block another plan or carry over to a different program', async t => {
  const {open, el, select, calls} = drawer(t);
  await open();
  el('choose-program').click();
  select('program', hf);
  assert.equal(el('override-reason').disabled, false);
  el('override-reason').value = 'short';
  select('plan', monthly);
  assert.equal(el('override-reason').willValidate, false);
  select('program', 'cohort');
  assert.equal(el('override-reason').value, '');
  select('plan', 'catalog:cohort:one_time');
  assert.equal(el('save-enrollment').disabled, true);
  select('program', hf);
  select('plan', monthly);
  el('save-enrollment').click();
  await tick();
  assert.equal(calls(saveRpc).length, 1);
  assert.equal(calls(overrideRpc).length, 0);
});

test('Annual eligibility cannot be bypassed by selecting the disabled option and a qualified annual plan bills once', async t => {
  const {open, el, select, calls, options, summary, replies} = drawer(t);
  await open();
  el('choose-program').click();
  select('program', hf);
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
  const {open, el, options, record, emit, replies, select} = drawer(t);
  options.plans = [];
  await open();
  el('choose-program').click();
  select('program', hf);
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
  delete options.plans[0].eligibility;
  await open();
  el('choose-program').click();
  select('program', hf);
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
  select('program', hf);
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
  const {open, el, replies, select} = drawer(t);
  let finish;
  replies[overrideRpc] = () => new Promise(resolve => { finish = resolve; });
  await open();
  el('choose-program').click();
  select('program', hf);
  el('override-reason').value = 'TEST approved eligibility';
  el('override-save').click();
  await open('TEST other');
  finish({error: {message: 'Old TEST error'}});
  await tick();
  assert.equal(el('status').textContent, '');
});

test('Program descriptions and ordered inclusions follow the selection without reviving outdated pricing', async t => {
  const {open, options, el, select, calls, emit} = drawer(t);
  const hfCopy = 'TEST Foundations <b>description</b>';
  const inclusions = ['TEST coaching', '<img src=x>', 'TEST classes'];
  Object.assign(options.programs[0], {description: hfCopy, inclusions});
  Object.assign(options.programs[1], {description: 'TEST group sessions', inclusions: ['TEST group support']});
  Object.assign(options.programs[2], {description: '  ', inclusions: ['', '  ', null]});
  options.plans[0].description = 'TEST three-month billing terms at $89/month';
  await open();
  el('choose-program').click();
  select('program', hf);
  const detail = el('plan-detail');
  const items = () => [...detail.querySelectorAll('li')].map(item => item.textContent);
  assert.ok(detail.textContent.includes(hfCopy));
  assert.deepEqual(items(), inclusions);
  assert.equal(detail.querySelector('img,b'), null);
  assert.equal(el('save-enrollment').disabled, true);
  assert.equal(el('annual-override').hidden, false);
  select('plan', monthly);
  assert.doesNotMatch(detail.textContent, /TEST three-month billing terms/);
  assert.match(detail.textContent, /99\.00\/month · 3-month minimum/);
  assert.deepEqual(items(), inclusions);
  select('program', 'cohort');
  assert.match(detail.textContent, /TEST group sessions/);
  assert.doesNotMatch(detail.textContent, /TEST Foundations|three-month billing terms/);
  assert.deepEqual(items(), ['TEST group support']);
  options.programs[1].description = 'Revised TEST sessions';
  options.programs[1].inclusions = ['TEST workbook', 'TEST live sessions'];
  emit('ra:program-catalog-changed');
  await tick();
  assert.equal(el('program').value, 'cohort');
  assert.match(detail.textContent, /Revised TEST sessions/);
  assert.deepEqual(items(), options.programs[1].inclusions);
  for (const program of ['accelerator', 'six']) {
    select('program', program);
    assert.doesNotMatch(detail.textContent, /Program description|What's included|TEST|undefined|null/);
    assert.equal(detail.querySelector('ul'), null);
  }
  assert.equal(calls(saveRpc).length, 0);
});

test('Saved enrollment shows current catalog copy before opening the form, independently of a proposed program', async t => {
  const {open, options, record, summary, el, select, emit, calls} = drawer(t);
  const plan = options.plans[3];
  Object.assign(options.programs[1], {description: 'TEST cohort', inclusions: ['TEST live Q&A']});
  Object.assign(record, {enrollment_created: true, program_code: plan.program_code,
    program_name: options.programs[1].name, enrollment_plan: plan});
  await open();
  assert.equal(el('enrollment-form').hidden, true);
  assert.equal(summary()['Program description'], 'TEST cohort');
  assert.equal(summary()["What's included"], 'TEST live Q&A');
  options.programs[1].description = 'TEST updated cohort';
  options.programs[1].inclusions = [];
  emit('ra:program-catalog-changed');
  await tick();
  assert.equal(summary()['Program description'], 'TEST updated cohort');
  assert.equal(summary()["What's included"], undefined);
  assert.equal(summary().Plan, plan.display_name);
  el('choose-program').click();
  select('program', hf);
  assert.doesNotMatch(el('plan-detail').textContent, /TEST updated cohort/);
  assert.equal(summary()['Program description'], 'TEST updated cohort');
  emit('ra:contact-closed');
  assert.equal(el('state').textContent, '');
  assert.equal(el('plan-detail').textContent, '');
  assert.equal(calls(saveRpc).length, 0);
});

const previewDeposit = 'preview_external_enrollment_deposit';
const saveDeposit = 'record_external_enrollment_deposit';
const saveReceipt = 'record_external_enrollment_receipt';

function intensive(t) {
  const f = drawer(t);
  const plan = f.options.plans.find(row => row.program_code === 'six');
  Object.assign(plan, {plan_code: 'catalog:six:one_time', catalog_cents: 900000,
    display_name: '6-Month Wellness Intensive — One time', currency: 'CAD'});
  Object.assign(f.record, {
    enrollment_created: true, activation_id: 'TEST six', enrollment_plan: plan, program_code: 'six',
    program_name: '6-Month Wellness Intensive', market_code: 'CA', currency: 'CAD', agreement_status: 'sent',
    agreement_mapping_ready: true, fixed_total_cents: 900000, terms_locked: false
  });
  return f;
}

const schedule = (count, amount) => Array.from({length: count}, (_, index) => ({
  due_date: '2027-0' + (index + 1) + '-01', amount_cents: amount
}));
const paidPlan = () => ({
  currency: 'CAD', total_cents: 900000, deposit_cents: 300000, paid_cents: 300000,
  threshold_cents: 300000, threshold_met: true, deposit_schedule: [],
  deposit_installment_count: 0, deposit_frequency: null, deposit_first_due_date: null,
  frequency: 'monthly', installment_count: 5, first_due_date: '2027-01-01', schedule: schedule(5, 120000)
});
function setBalance(f, count = 5) {
  f.select('frequency', 'monthly');
  f.select('installment-count', String(count));
  f.select('first-due', '2027-01-01');
}

test('Opening enrollment cannot select Foundations or save a program silently', async t => {
  const {open, el, calls, select, record} = drawer(t);
  record.program_code = hf; // An unrelated contact default is not an assignment.
  await open();
  el('choose-program').click();
  assert.equal(el('program').value, '');
  assert.equal(el('plan').disabled, true);
  el('enrollment-form').requestSubmit();
  assert.equal(calls(saveRpc).length, 0);
  select('program', hf);
  assert.equal(el('plan').value, '');
  assert.equal(el('save-enrollment').disabled, true);
  select('plan', monthly);
  el('save-enrollment').click();
  await tick();
  assert.equal(calls(saveRpc).length, 1);
});

test('Corrections and current signing blockers appear on the right record, even when the prior enrollment looked active', async t => {
  const {open, el, record, summary, emit} = intensive(t);
  Object.assign(record, {ready_for_access: true,
    last_correction: {actor: 'TEST <b>Owner</b>', changed_at: '2026-12-12T17:32:00Z',
      from_program: 'Holistic Foundations', from_plan: 'Monthly Flex', to_program: record.program_name, to_plan: 'One time'}
  });
  for (const reason of ['Assign a contract first.', 'The linked account does not match.', 'Agreement has expired.']) {
    record.signing_blocker = reason;
    await open();
    assert.equal(el('next').textContent, reason);
    assert.equal(el('choose-program').disabled, false);
    assert.match(summary()['Last correction'], /TEST <b>Owner<\/b>.*Holistic Foundations.*Monthly Flex.*6-Month Wellness Intensive.*One time.*2026/);
    assert.equal(el('state').querySelector('b'), null);
  }
  Object.assign(record, {terms_locked: true, agreement_status: 'signed', signing_blocker: null});
  await open();
  assert.equal(el('choose-program').disabled, true);
  assert.equal(el('record-external').hidden, true);
  emit('ra:contact-closed');
  assert.equal(el('state').textContent, '');
  assert.equal(el('next').textContent, '');
});

test('Fixed total and deposit yield a read-only schedule and no enrollment checkout', async t => {
  const f = intensive(t), {el, open, record, replies, calls, select, summary, payments} = f;
  replies[previewDeposit] = () => ({data: paidPlan()});
  replies[saveDeposit] = () => ({data: Object.assign(record, {external_payment: paidPlan()})});
  await open();
  el('record-external').click();
  assert.equal(el('threshold').value, '3000.00');
  assert.match(el('external-plan').textContent, /9,000\.00/);
  select('deposit', '3000');
  assert.equal(el('deposit-installments').hidden, true);
  setBalance(f);
  await tick();
  const args = {p_contact_id: 'TEST client', p_activation_id: 'TEST six', p_plan_code: 'catalog:six:one_time',
    p_expected_total_cents: 900000, p_deposit_cents: 300000, p_threshold_cents: 300000, p_deposit_frequency: null,
    p_deposit_installment_count: 0, p_deposit_first_due_date: null,
    p_frequency: 'monthly', p_installment_count: 5, p_first_due_date: '2027-01-01'};
  assert.deepEqual(calls(previewDeposit), [{name: previewDeposit, ...args}]);
  assert.match(el('external-total').textContent, /5 monthly.*1,200\.00.*6,000\.00 remaining/);
  assert.equal(el('external-schedule').querySelectorAll('li').length, 5);
  assert.equal(el('external-schedule').querySelector('input'), null);
  assert.equal(calls(saveDeposit).length, 0);
  el('save-external').click();
  el('external-form').requestSubmit();
  await tick();
  assert.deepEqual(calls(saveDeposit), [{name: saveDeposit, ...args}]);
  assert.equal(el('record-external').hidden, true);
  assert.match(summary().Payment, /3,000\.00 received.*6,000\.00 remaining.*9,000\.00 total/);
  record.agreement_status = 'signed';
  record.terms_locked = true;
  await open();
  assert.equal(el('request-payment').disabled, true);
  assert.equal(el('receipt-form').hidden, false);
  assert.equal(payments.length, 0);
});

test('Two phases allow a custom threshold, nine months for a six-month program and retry-safe receipts after signing', async t => {
  const f = intensive(t), {el, open, record, replies, calls, select, summary} = f;
  const plan = {...paidPlan(), deposit_cents: 0, paid_cents: 0, threshold_cents: 270000, threshold_met: false,
    deposit_frequency: 'biweekly', deposit_installment_count: 2, deposit_first_due_date: '2026-12-01',
    deposit_schedule: [{amount_cents: 135000, due_date: '2026-12-01'}, {amount_cents: 135000, due_date: '2026-12-15'}],
    installment_count: 9, schedule: schedule(9, 70000)};
  replies[previewDeposit] = () => ({data: plan});
  replies[saveDeposit] = () => ({data: Object.assign(record, {external_payment: plan})});
  await open();
  el('record-external').click();
  select('threshold', '2700');
  select('deposit', '0');
  assert.equal(el('deposit-installments').hidden, false);
  setBalance(f, 9);
  assert.equal(calls(previewDeposit).length, 0);
  select('deposit-frequency', 'biweekly');
  select('deposit-count', '2');
  select('deposit-first-due', '2026-12-01');
  await tick();
  assert.equal(el('external-schedule').querySelectorAll('li').length, 11);
  assert.match(el('external-schedule').textContent, /Deposit.*2026-12-15.*Remainder.*2027-09-01/);
  el('save-external').click();
  await tick();
  assert.equal(calls(saveDeposit)[0].p_threshold_cents, 270000);
  assert.equal(calls(saveDeposit)[0].p_deposit_cents, 0);
  assert.match(summary().Billing, /Phase 1/);
  assert.match(summary()['Deposit threshold'], /2,700\.00 to go/);
  Object.assign(record, {terms_locked: true, agreement_status: 'signed'});
  await open();
  assert.match(el('next').textContent, /Waiting for the deposit/);
  replies[saveReceipt] = () => ({error: {message: 'TEST timeout'}});
  select('receipt-amount', '1350');
  el('save-receipt').click();
  await tick();
  assert.match(el('status').textContent, /timeout/);
  replies[saveReceipt] = ({p_received_cents}) => {
    plan.paid_cents += p_received_cents;
    plan.threshold_met = plan.paid_cents >= plan.threshold_cents;
    return {data: record};
  };
  el('save-receipt').click();
  await tick();
  assert.match(summary()['Deposit threshold'], /1,350\.00 to go/);
  assert.deepEqual(calls(saveReceipt)[0], calls(saveReceipt)[1]);
  select('receipt-amount', '1350');
  el('save-receipt').click();
  await tick();
  assert.notEqual(calls(saveReceipt)[2].p_receipt_id, calls(saveReceipt)[1].p_receipt_id);
  assert.match(summary().Billing, /Phase 2/);
  assert.match(summary()['Deposit threshold'], /threshold reached/);
  assert.match(summary()['Remainder plan'], /9 monthly.*700\.00/);
  assert.equal(calls(saveDeposit).length, 1);
  assert.equal(el('request-payment').disabled, true);
});

test('Full payment skips both phases, and stale, malformed or unauthorized previews cannot be saved', async t => {
  const f = intensive(t), {el, open, record, replies, calls, select, denied} = f;
  let finish;
  replies[previewDeposit] = () => new Promise(resolve => {finish = resolve;});
  await open();
  el('record-external').click();
  select('deposit', '3000');
  setBalance(f);
  assert.equal(el('save-external').disabled, true);
  select('deposit', '9001');
  finish({data: paidPlan()});
  await tick();
  assert.equal(el('external-schedule').textContent, '');
  assert.equal(el('save-external').disabled, true);
  replies[previewDeposit] = () => ({data: paidPlan()});
  select('deposit', '8999');
  await tick();
  assert.match(el('external-total').textContent, /terms changed/);
  assert.equal(el('save-external').disabled, true);
  replies[previewDeposit] = () => ({data: {...paidPlan(), deposit_cents: 900000, paid_cents: 900000,
    frequency: null, installment_count: 0, first_due_date: null, schedule: []}});
  select('deposit', '9000');
  await tick();
  assert.equal(el('installments').hidden, true);
  assert.equal(el('deposit-installments').hidden, true);
  assert.equal(el('save-external').disabled, false);
  assert.equal(calls(previewDeposit).at(-1).p_first_due_date, null);
  denied.add('finance.manage');
  el('save-external').click();
  assert.equal(calls(saveDeposit).length, 0);
  denied.clear();
  record.fixed_total_cents = null;
  await open('TEST other');
  assert.equal(el('deposit').value, '');
  assert.equal(el('record-external').hidden, true);
  assert.match(el('state').textContent, /one-time price and program currency/);
});

test('Action Center opens only the same client’s enrollment picker and never writes defaults or receipts', async t => {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts:'outside-only'});
  t.after(() => window.close());
  const doc = window.document, el = id => doc.getElementById(id);
  const emit = id => doc.dispatchEvent(new window.CustomEvent('ra:contact-opened', {detail:{contact:{id},contactId:id}}));
  const tables = {
    admin_contact_journey_summary: {journey_id:'journey', contact_id:'TEST A', current_step_key:'payment_agreement', journey_key:'direct_membership'},
    contact_journey_steps: {id:'step', journey_id:'journey', step_key:'payment_agreement'},
    journey_action_templates: [], journey_step_actions: []
  };
  const reads = [];
  const db = {from(table) {
    reads.push(table);
    const result = {data:tables[table] ?? null};
    const q = {then:resolve=>resolve(result), maybeSingle:async()=>result};
    for(const method of ['select','eq','in','order','limit'])q[method]=()=>q;
    return q;
  }};
  let allowed=true, clicks=0;
  window.RA_PORTAL = {authClient:db, currentUserId:()=> 'TEST Owner', currentStaffRole:()=> 'owner',
    staffDirectory:()=>[], titleCase:value=>value, hasPermission:key=>key!=='finance.manage'||allowed};
  window.eval(readFileSync('portal/portal-action-center.js','utf8'));
  el('contact-content').classList.remove('hidden');
  el('client-lifecycle-section').hidden=false;
  el('client-lifecycle-section').scrollIntoView=()=>{};
  el('lifecycle-choose-program').addEventListener('click',()=>clicks++);
  emit('TEST A');
  el('journey-action-center').click();
  await tick();
  assert.equal(el('action-center-activation').classList.contains('hidden'), false);
  for (const field of ['activation-program', 'activation-amount', 'activation-currency']) {
    assert.equal(el(field).value, '');
    assert.equal(el(field).disabled, true);
  }
  assert.equal(reads.includes('contact_tags'), false);
  el('activation-save').click();
  assert.equal(clicks,1);
  assert.equal(el('journey-action-modal').getAttribute('aria-hidden'),'true');
  el('journey-action-center').click();
  await tick();
  allowed=false;
  el('activation-save').click();
  assert.match(el('activation-status-message').textContent,/permission/);
  allowed=true;
  emit('TEST B');
  await tick();
  el('activation-save').click();
  assert.match(el('activation-status-message').textContent,/record changed/);
  assert.equal(clicks,1);
});

test('A fixed catalog amount saves only together with the server-previewed external schedule', async t => {
  const f=drawer(t);
  const {open, options, replies, el, select, calls, record, summary}=f;
  const plan=options.plans.find(p=>p.program_code==='six');
  Object.assign(plan,{billing_cadence:'one_time',catalog_cents:900000,currency:'CAD',plan_code:'catalog:six:one_time'});
  const save='enroll_with_external_schedule';
  replies[save]=({p_preview})=>p_preview?{data:paidPlan()}:{data:Object.assign(record,{
    enrollment_created:true,activation_id:'TEST atomic',currency:'CAD',market_code:'CA',program_code:'six',
    program_name:'TEST intensive',enrollment_plan:plan,external_payment:paidPlan()
  })};
  await open();
  el('choose-program').click();
  select('program','six');
  select('plan',plan.plan_code);
  assert.match(el('plan-detail').textContent,/payment schedule/);
  el('save-enrollment').click();
  assert.equal(el('external-form').hidden,false);
  assert.equal(calls(saveRpc).length,0);
  el('cancel-external').click();
  assert.equal(el('enrollment-form').hidden,false);
  el('save-enrollment').click();
  select('deposit','3000');
  setBalance(f);
  await tick();
  assert.equal(calls(save)[0].p_preview,true);
  assert.equal(calls(save)[0].p_schedule.currency,'CAD');
  assert.equal(el('save-external').disabled,false);
  el('save-external').click();
  await tick();
  assert.equal(calls(save).length,2);
  assert.equal(calls(save)[1].p_preview,false);
  assert.equal(calls(saveRpc).length,0);
  assert.equal(summary().Enrollment,'Saved');
  assert.equal(el('request-payment').disabled,true);
});

// Exercise the real permission and Action Center handlers together with the
// drawer. Do not pre-enable permissions or substitute a click-counting stub.
async function enrollmentEntry(t, late) {
  const {window} = new JSDOM(readFileSync('portal/index.html', 'utf8'), {runScripts:'outside-only'});
  t.after(() => {emit('ra:staff-access-reset'); window.close();});
  const doc = window.document, el = id => doc.getElementById(id);
  const emit = (type, detail) => doc.dispatchEvent(new window.CustomEvent(type, {detail}));
  const contactId = 'TEST contact';
  const tables = {
    admin_contact_journey_summary: {journey_id:'journey', contact_id:contactId, current_step_key:'payment_agreement', journey_key:'direct_membership'},
    contact_journey_steps: {id:'step', journey_id:'journey', step_key:'payment_agreement'},
    journey_action_templates: [], journey_step_actions: []
  };
  const grants = ['finance.manage','finance.view','crm.view','crm.manage'].map(permission_key => ({permission_key, allowed:true}));
  const calls = [];
  let grant;
  const permissions = new Promise(resolve => {grant=resolve;});
  const db = {
    auth: {onAuthStateChange() {}},
    from(table) {
      if (table==='my_staff_permissions_view') return {select: () => permissions};
      const result = {data:tables[table] ?? null};
      const q = {then:resolve=>resolve(result), maybeSingle:async()=>result};
      for (const method of ['select','eq','in','order','limit']) q[method]=()=>q;
      return q;
    },
    async rpc(name, args) {
      calls.push({name,...args});
      assert.equal(args.p_contact_id,contactId);
      if (name===stateRpc) return {data:{enrollment_created:false,terms_locked:false}};
      assert.equal(name,optionsRpc);
      return {data:{market_code:'CA',programs:[{program_code:hf,name:'Holistic Foundations'}],plans:[]}};
    }
  };
  window.RA_PORTAL = {
    authClient:db, currentUserId:()=> 'TEST Owner', currentStaffRole:()=> 'owner',
    staffDirectory:()=>[], titleCase:value=>value, captureStaffSession:()=>({userId:'TEST Owner'}),
    createAuthenticatedTaskGuard:()=>({begin:()=>({session:{userId:'TEST Owner'}}),current:()=>true,cancel(){}})
  };
  el('client-lifecycle-section').scrollIntoView=()=>{};
  for (const file of ['js/foundations-pricing.js','portal/portal-action-center.js','portal/portal-permissions.js','portal/portal-client-lifecycle.js']) {
    window.eval(readFileSync(file,'utf8'));
  }
  el('contact-content').classList.remove('hidden');
  const open=()=>emit('ra:contact-opened',{contactId,contact:{id:contactId},enrollmentStatus:null});
  emit('ra:staff-session-ready');
  if (late) open();
  assert.deepEqual(calls,[]);
  grant({data:grants});
  await tick();
  if (!late) open();
  await tick();
  return {window,el,emit,open,grants,calls};
}

test('Program & Next Steps survives the contact opening before the authorized staff permission response', async t => {
  const {el,calls,window}=await enrollmentEntry(t,true);
  assert.equal(el('client-lifecycle-section').hidden,false);
  el('lifecycle-choose-program').click();
  assert.equal(el('lifecycle-enrollment-form').hidden,false);
  assert.equal(window.document.activeElement.id,'lifecycle-program');
  assert.deepEqual(calls.map(c=>c.name),[stateRpc,optionsRpc]);
});

test('Open Client Enrollment becomes visible after the initial permission check and opens the same contact picker', async t => {
  const {el,calls,window,grants,emit}=await enrollmentEntry(t,false);
  el('journey-action-center').click();
  await tick();
  assert.equal(el('activation-save').textContent,'Open Client Enrollment');
  assert.equal(el('action-center-activation').classList.contains('hidden'),false);
  assert.equal(el('action-center-operational').classList.contains('permission-hidden'),false);
  assert.equal(el('action-center-operational').hasAttribute('aria-hidden'),false);
  el('activation-save').click();
  assert.equal(el('journey-action-modal').classList.contains('hidden'),true);
  assert.equal(el('lifecycle-enrollment-form').hidden,false);
  assert.equal(window.document.activeElement.id,'lifecycle-program');
  grants.forEach(g=>{g.allowed=false;});
  emit('ra:permissions-refresh');
  await tick();
  assert.equal(el('action-center-operational').classList.contains('permission-hidden'),true);
  assert.equal(el('client-lifecycle-section').hidden,true);
  assert.deepEqual(calls.map(c=>c.name),[stateRpc,optionsRpc]);
});

test('Late permissions cannot reopen a closed contact and a failed read can be retried without saving', async t => {
  const {open,denied,emit,el,replies,calls,options}=drawer(t);
  denied.add('finance.manage');
  await open('TEST closed');
  emit('ra:contact-closed');
  denied.clear();
  emit('ra:permissions-loaded');
  await tick();
  assert.equal(calls(stateRpc).length,0);
  assert.equal(el('choose-program').closest('section').hidden,true);
  replies[optionsRpc]=()=>({error:{message:'Temporary catalog failure'}});
  await open('TEST current');
  assert.equal(el('retry').hidden,false);
  assert.equal(el('choose-program').disabled,true);
  replies[optionsRpc]=()=>({data:options});
  el('retry').click();
  await tick();
  assert.equal(el('retry').hidden,true);
  assert.equal(el('enrollment-form').hidden,false);
  assert.deepEqual(calls(optionsRpc).map(call=>call.p_contact_id),['TEST current','TEST current']);
  assert.equal(calls(saveRpc).length,0);
});

test('Staff can distinguish a Square receipt from generic credit in the enrollment summary', async t => {
  const {record,open,summary,el,payments,emit}=drawer(t);
  Object.assign(record,{program_code:'total-wellness-12',activation_id:'TEST',agreement_status:'signed',
    currency:'USD',amount_cents:3000000,enrollment_created:true,agreement_mapping_ready:true,
    payment_satisfied:true,payment_status:'partially_paid',staff_finance_review:true,
    total_cents:3000000,balance_cents:2000000,credited_cents:1000000,payment_summary:{square_cents:1000000}});
  await open();
  assert.match(summary()['Paid via Square'],/10,000/);
  assert.match(summary().Payment,/10,000.*credited.*20,000.*still owed/);
  el('request-payment').click();
  assert.equal(payments.length,0);
  const projection=el('state').ownerDocument.defaultView.RA_PORTAL.enrollmentPaymentStatus;
  assert.equal(projection('TEST').viaSquare,true);
  assert.equal(projection('other'),null);
  record.payment_summary.square_cents=0;
  emit('ra:lifecycle-enrollment-saved',{activationId:'TEST',contactId:'TEST client'});
  await tick();
  assert.equal(projection('TEST').viaSquare,false);
  assert.equal(summary()['Paid via Square'],undefined);
});

test('Member sees a recorded payment, remaining balance and dashboard instead of a duplicate payment request', async t=>{
  const {window}=new JSDOM(readFileSync('member/onboarding/index.html','utf8'),
    {url:'https://example.invalid/member/onboarding/',runScripts:'outside-only'});
  t.after(()=>window.close());
  const row={program_name:'TEST',program_code:'total-wellness-12',payment_satisfied:true,requirements_complete:true,
    payment_summary:{currency:'USD',credited_cents:1000000,balance_cents:2000000,square_cents:1000000,
      schedule:[{due_on:'2027-02-01',amount_cents:2000000}]}};
  window.RVA_ENV={appOrigin:window.location.origin};
  window.supabase={createClient:()=>({
    auth:{onAuthStateChange(){},getUser:async()=>({data:{user:{id:'TEST',email:'local@example.invalid',email_confirmed_at:'now'}}})},
    rpc:async name=>({data:name==='my_onboarding_context'?{enrollments:[row],agreements:[],full_access:true}:[]})
  })};
  window.eval(readFileSync('member/onboarding/onboarding.js','utf8'));
  await tick();
  const card=window.document.querySelector('#enrollments article');
  assert.ok(card,window.document.getElementById('status').textContent);
  assert.match(card.textContent,/Paid via Square.*10,000.*20,000.*remaining/);
  assert.match(card.textContent,/2027-02-01.*20,000/);
  assert.doesNotMatch(card.textContent,/Awaiting Payment|Payment Required/);
  assert.equal(card.querySelector('a').pathname,'/member/app/');
});
