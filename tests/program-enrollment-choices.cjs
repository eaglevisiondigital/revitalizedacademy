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
    ['six', '6-Month Wellness Intensive'], ['twelve', '12-Month Total Wellness Intensive']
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
    [previewRpc]: ({p_country}) => ({data: {...options, country_required: true, market_code: p_country}}),
    [stateRpc]: () => ({data: record}),
    [saveRpc]: ({p_plan_code}) => {
      const plan = options.plans.find(p => p.plan_code === p_plan_code);
      Object.assign(record, {
        enrollment_created: true, activation_id: 'TEST activation', enrollment_plan: structuredClone(plan),
        program_code: plan.program_code, program_name: programs.find(p => p.program_code === plan.program_code).name,
        plan_code: plan.catalog_only ? null : plan.plan_code, billing_cadence: plan.billing_cadence,
        billing_interval_months: plan.billing_interval_months,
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
    el(id).dispatchEvent(new window.Event('change', {bubbles: true}));
  }
  return {options, record, denied, replies, payments, open, select, emit, el,
    calls: name => calls.filter(call => call.name === name),
    summary: () => Object.fromEntries([...el('state').querySelectorAll('div')].map(row =>
      [row.querySelector('dt').textContent, row.querySelector('dd').textContent]))};
}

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
  assert.deepEqual([...el('plan').options].slice(1).map(o => o.text.split(' · ')[0]), [
    'Holistic Foundations Monthly Flex', 'Holistic Foundations 3-Month Commitment', 'Established Member Annual'
  ]);
  assert.equal(el('plan').options[3].disabled, true);
  assert.equal(el('annual-override').hidden, true);
  assert.equal(el('override-save').disabled, true);
  el('override-reason').value = 'TEST eligibility';
  el('override-save').click();
  select('plan', monthly);
  assert.match(el('plan-detail').textContent, /89\.00\/month/);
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
  assert.equal(el('save-enrollment').disabled, false);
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

test('Program changes clear stale choices and all four catalog programs save and reopen without billing actions', async t => {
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
  select('program', hf);
  select('plan', monthly);
  assert.match(el('plan-detail').textContent, /267\.00 minimum/);
  el('save-enrollment').click();
  await tick();
  assert.deepEqual(calls(saveRpc), [{name: saveRpc, p_contact_id: 'TEST client', p_plan_code: monthly}]);
  assert.equal(summary().Plan, 'Holistic Foundations 3-Month Commitment');
  assert.match(summary().Billing, /89\.00\/month.*3-month minimum/);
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

test('Approved multi-month prices show the monthly equivalent and exact charge in the picker and saved summary', async t => {
  const {open, options, record, select, el, summary, calls} = drawer(t);
  const cad = new Intl.NumberFormat(undefined, {style: 'currency', currency: 'CAD'});
  const intervals = [[3, 267], [6, 534], [12, 1068]];
  options.plans = intervals.map(([months, total]) => ({
    program_code: hf, plan_code: 'test_' + months, display_name: 'TEST ' + months + '-month billing',
    billing_cadence: 'monthly', billing_interval_months: months, amount_cents: total * 100,
    currency: 'CAD', eligibility: {eligible: true}
  }));
  await open();
  for (const [months, total] of intervals) {
    const charge = cad.format(89) + '/month · ' + cad.format(total) + ' every ' + months + ' months';
    const name = 'TEST ' + months + '-month billing';
    el('choose-program').click();
    select('program', hf);
    select('plan', 'test_' + months);
    assert.equal(el('plan').selectedOptions[0].text, name + ' · ' + charge);
    assert.equal(el('plan-detail').querySelector('strong').textContent, name + ' · ' + charge);
    el('save-enrollment').click();
    await tick();
    assert.equal(summary().Plan, name);
    assert.equal(summary().Billing, charge);
    assert.deepEqual(calls(saveRpc).at(-1), {name: saveRpc, p_contact_id: 'TEST client', p_plan_code: 'test_' + months});
    // Previously saved records may carry the interval only in the activation or only in its snapshot.
    if (months === 3) delete record.enrollment_plan;
    else delete record.billing_interval_months;
    await open();
    assert.equal(summary().Billing, charge);
  }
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
  delete options.plans[1].eligibility;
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

test('Program descriptions and ordered inclusions follow the selection and keep plan-specific guidance', async t => {
  const {open, options, el, select, calls, emit} = drawer(t);
  const hfCopy = 'TEST Foundations <b>description</b>';
  const inclusions = ['TEST coaching', '<img src=x>', 'TEST classes'];
  Object.assign(options.programs[0], {description: hfCopy, inclusions});
  Object.assign(options.programs[1], {description: 'TEST group sessions', inclusions: ['TEST group support']});
  Object.assign(options.programs[2], {description: '  ', inclusions: ['', '  ', null]});
  options.plans[1].description = 'TEST three-month billing terms';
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
  assert.match(detail.textContent, /TEST three-month billing terms/);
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
const previewSigned = 'preview_signed_enrollment_supersession';
const replaceSigned = 'supersede_signed_enrollment';
const signedReason = 'Correct the program selected at enrollment.';
const firstDue = '2099-01-01';
function signedFixture(t) {
  const f = drawer(t);
  const target = f.options.plans.find(p => p.program_code === 'six');
  Object.assign(f.options, {country_required: false});
  Object.assign(target, {plan_code: 'catalog:six:one_time', currency: 'CAD', billing_cadence: 'one_time',
    catalog_cents: 900000, display_name: '6-Month Intensive'});
  Object.assign(f.record, {
    email: 'synthetic@example.invalid', account_claimed: true, enrollment_created: true, activation_id: 'old',
    program_code: hf, program_name: 'Holistic Foundations', plan_code: 'holistic_foundations_6_month',
    agreement_status: 'signed', agreement_count: 1, agreement_mapping_ready: true, terms_locked: true,
    activation_status: 'pending', membership_status: 'pending', member_access: 'onboarding', currency: 'CAD',
    amount_cents: 47400, billing_interval_months: 6, payment_status: 'pending', payment_satisfied: false
  });
  const preview = {
    original_agreement_id: 'original', currency: 'CAD', total_cents: 900000, deposit_cents: 300000,
    balance_cents: 600000, program_name: target.display_name, contract_name: 'Synthetic published contract',
    contract_version: 'MK7-6-MONTH', rendered_content_text: 'Synthetic terms <b>unaltered</b>', review_hash: 'reviewed',
    schedule: schedule(5, 120000).map(row => ({...row, due_date: row.due_date.replace('2027', '2099')}))
  };
  f.replies[previewSigned] = () => ({data: preview});
  const fill = () => {
    f.el('supersede').click();
    for (const [field, value] of Object.entries({
      plan: target.plan_code, deposit: '3000', frequency: 'monthly', count: '5', 'first-due': firstDue, reason: signedReason
    })) f.select('supersede-' + field, value);
  };
  return {...f, preview, target, fill};
}

test('Signed correction uses an explicit review, payment attestation and a single hash-bound assignment', async t => {
  const {open, el, record, target, fill, replies, calls, summary, payments, preview} = signedFixture(t);
  replies[replaceSigned] = () => {
    const supersession = {agreement_id: 'replacement', original_agreement_id: 'original', old_program_name: record.program_name,
      reason: signedReason, actor: 'Synthetic operator', actor_id: 'test-staff', superseded_at: '2026-12-13T22:00:00Z'};
    Object.assign(record, {activation_id: 'new', agreement_status: 'sent', payment_satisfied: true,
      payment_status: 'paid', plan_code: null, enrollment_plan: target, program_name: target.display_name, supersession,
      external_payment: {...paidPlan(), schedule: preview.schedule, first_due_date: firstDue, supersession: true}});
    return {data: {...supersession, activation_id: 'new', review_hash: 'reviewed'}};
  };
  await open();
  assert.equal(el('choose-program').disabled, true);
  assert.equal(el('record-external').hidden, true);
  assert.equal(el('supersede').hidden, false);
  fill();
  assert.match(el('supersede-form').textContent, /one signer.*exact contract/);
  assert.equal(el('request-payment').disabled, true);
  assert.equal(el('supersede-plan').options.length, 2);
  assert.equal(el('supersede-save'), null);
  el('supersede-preview').click();
  await tick();
  const args = {p_contact_id: 'TEST client', p_activation_id: 'old', p_plan_code: target.plan_code,
    p_deposit_cents: 300000, p_frequency: 'monthly', p_installment_count: 5, p_first_due_date: firstDue, p_reason: signedReason};
  assert.deepEqual(calls(previewSigned), [{name: previewSigned, ...args}]);
  assert.match(el('supersede-review').textContent, /9,000\.00.*3,000\.00.*6,000\.00.*1,200\.00.*MK7-6-MONTH.*original.*<b>unaltered<\/b>/);
  assert.equal(el('supersede-review').querySelector('b'), null);
  assert.equal(el('supersede-review').querySelectorAll('li').length, 5);
  assert.equal(el('supersede-save').disabled, true);
  el('supersede-form').requestSubmit();
  assert.equal(calls(replaceSigned).length, 0);
  el('supersede-confirm').click();
  el('supersede-save').click();
  el('supersede-save').click();
  await tick();
  await tick(); // openContact refreshes the original record asynchronously.
  assert.deepEqual(calls(replaceSigned), [{name: replaceSigned, ...args, p_review_hash: 'reviewed'}]);
  for (const rpc of [saveRpc, saveDeposit, saveReceipt, 'assign_enrollment_agreement'])assert.equal(calls(rpc).length, 0);
  assert.equal(el('supersede-form'), null);
  assert.equal(el('supersede').hidden, true);
  assert.match(summary()['Superseded agreement'], /Holistic Foundations.*original/);
  assert.equal(summary()['Replacement agreement'], 'replacement');
  assert.equal(summary()['Replaced by'], 'Synthetic operator');
  assert.equal(summary()['Reason for replacement'], signedReason);
  assert.match(el('next').textContent, /review and sign.*login/);
  assert.equal(el('request-payment').textContent, 'View member payment link');
  el('request-payment').click();
  assert.deepEqual(payments, [{contactId: 'TEST client', activationId: 'new'}]);
});

test('The correction action is restricted to a single eligible pending signed enrollment', async t => {
  const {open, el, calls, record} = signedFixture(t);
  const signed = structuredClone(record);
  for (const restriction of [
    {agreement_count: 2}, {agreement_status: 'waived'}, {agreement_status: 'sent'},
    {agreement_publication_status: 'held'}, {signing_blocker: 'Trial offer'}, {agreement_mapping_ready: false},
    {payment_satisfied: true}, {payment_status: 'processing'}, {activation_status: 'active'},
    {membership_status: 'active'}, {account_claimed: false}, {terms_locked: false}
  ]) {
    Object.assign(record, signed, {agreement_publication_status: 'released', signing_blocker: null}, restriction);
    await open();
    assert.equal(el('supersede').hidden, true, JSON.stringify(restriction));
    el('supersede').click();
    assert.equal(el('supersede-form'), null);
  }
  assert.equal(calls(previewSigned).length, 0);
  assert.equal(calls(replaceSigned).length, 0);
});

test('Signed correction rejects missing currency, malformed previews, unreviewed edits and loss of permissions', async t => {
  const {el, open, calls, select, fill, target, preview, denied, emit} = signedFixture(t);
  target.currency = null;
  await open();
  el('supersede').click();
  assert.match(el('supersede-note').textContent, /currency/);
  assert.equal(el('supersede-preview').hidden, true);
  el('supersede-cancel').click();
  target.currency = 'CAD';
  await open();
  fill();
  select('supersede-reason', '   short    ');
  el('supersede-preview').click();
  assert.equal(calls(previewSigned).length, 0);
  select('supersede-reason', signedReason);
  preview.schedule[0].amount_cents -= 1;
  el('supersede-preview').click();
  await tick();
  assert.match(el('supersede-note').textContent, /do not match/);
  assert.equal(el('supersede-save'), null);
  preview.schedule[0].amount_cents += 1;
  el('supersede-preview').click();
  await tick();
  el('supersede-confirm').click();
  select('supersede-deposit', '3100');
  assert.equal(el('supersede-save'), null);
  select('supersede-deposit', '3000');
  el('supersede-preview').click();
  await tick();
  assert.equal(el('supersede-confirm').checked, false);
  el('supersede-confirm').click();
  denied.add('finance.manage');
  el('supersede-save').click();
  assert.equal(calls(replaceSigned).length, 0);
  emit('ra:permissions-loaded');
  assert.equal(el('supersede-form'), null);
  assert.equal(el('supersede').hidden, true);
});

test('Late signed preview cannot cross contacts or expose stale terms after a new selection', async t => {
  const {open, el, record, calls, fill, replies, preview, select} = signedFixture(t);
  let finish;
  replies[previewSigned] = () => new Promise(resolve => {finish = resolve;});
  await open();
  fill();
  el('supersede-preview').click();
  select('supersede-count', '4');
  finish({data: preview});
  await tick();
  assert.equal(el('supersede-save'), null);
  select('supersede-count', '5');
  el('supersede-preview').click();
  record.member_access = 'active';
  await open('TEST different');
  finish({data: preview});
  await tick();
  assert.equal(el('supersede-review'), null);
  assert.equal(el('supersede').hidden, true);
  assert.equal(calls(replaceSigned).length, 0);
});

test('Stale or ambiguous assignment results never announce a successful supersession or permit a blind retry', async t => {
  const {open, el, calls, fill, replies} = signedFixture(t);
  for (const reply of [{error: {message: 'The reviewed agreement changed.'}},
    {data: {agreement_id: 'original', original_agreement_id: 'original', activation_id: 'new', review_hash: 'changed'}}]) {
    replies[replaceSigned] = () => reply;
    await open();
    fill();
    el('supersede-preview').click();
    await tick();
    el('supersede-confirm').click();
    el('supersede-save').click();
    await tick();
    assert.match(el('status').textContent, /Reopen this record/);
    assert.equal(el('supersede-form'), null);
    assert.equal(el('supersede').hidden, true);
    assert.equal(el('request-payment').disabled, true);
  }
  assert.equal(calls(replaceSigned).length, 2);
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
