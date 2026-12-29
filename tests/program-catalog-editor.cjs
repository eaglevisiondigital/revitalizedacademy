'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { JSDOM } = require('jsdom');
const { installBetaFixture } = require('./helpers/beta-core-fixture.cjs');

const read = name => fs.readFileSync('portal/' + name, 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const timestamp = '2026-12-12T12:00:00.123456+00:00';

async function fixture(t, manage = true) {
  const { window } = new JSDOM(read('index.html'), { runScripts: 'outside-only', url: 'http://localhost/portal/' });
  t.after(() => window.close());
  const { state } = installBetaFixture(window);
  const doc = window.document;
  const session = { userId: 'staff-a', epoch: 1 };
  window.RA_PORTAL.captureStaffSession = () => session;
  window.RA_PORTAL.isStaffSessionCurrent = token => token === session;
  if (manage) state.rights.add('programs.manage');
  state.tables.program_catalog = [
    ['holistic-foundations', 'Holistic Foundations', 'membership', 6, { weekly_cents: 2500, monthly_cents: 8900 }, { family_profiles: 5 }],
    ['vitality-accelerator-cohort', 'Vitality Accelerator Cohort', 'cohort', null, { one_time_cents: 100000 }, { duration_days: 40 }],
    ['vitality-accelerator', 'Vitality Accelerator', 'coaching', null, { one_time_cents: 200000 }, { duration_days: 40 }],
    ['total-wellness-6', '6-Month Wellness Intensive', 'coaching', 6, {}, {}],
    ['total-wellness-12', '12-Month Total Wellness Intensive', 'coaching', 12, {}, {}],
    ['test-program', 'TEST Program', 'membership', 6, { monthly_cents: 0 }, {}],
  ].map(([program_code, name, program_type, default_commitment_months, pricing, metadata]) => ({
    program_code, name, program_type, default_commitment_months, pricing, metadata, updated_at: timestamp, active: true
  }));
  window.eval(fs.readFileSync('js/foundations-pricing.js', 'utf8'));
  window.eval(read('portal-programs.js'));
  await tick();
  const open = index => {
    doc.querySelectorAll('.program-catalog-card button')[index].click();
    return doc.querySelector('#program-catalog-form');
  };
  return { doc, state, open, emit: name => doc.dispatchEvent(new window.CustomEvent(name)),
    writes: () => state.calls.filter(call => call.name === 'staff_update_program') };
}

test('Holistic Foundations shows enrollment options while the editor retains saved catalog values', async t => {
  const { doc, open, writes } = await fixture(t);
  const cards = doc.querySelectorAll('.program-catalog-card');
  const card = cards[0];
  assert.deepEqual([...card.querySelector('.program-catalog-price').children].map(el => el.textContent), [
    '$99 a month', '3-month minimum', 'Or pay $267 for the first three months up front. Longer plans cost $474 for 6 months or $828 for 12 months.'
  ]);
  assert.doesNotMatch(card.textContent, /week|\$89|6-month membership/i);
  assert.doesNotMatch(card.querySelector('.program-catalog-meta').textContent, /6 Months/);
  assert.match(cards[5].textContent, /\$0\/month.*6 Months/);
  const form = open(0);
  assert.match(form.parentElement.querySelector('.program-content-intro').textContent, /saved catalog values/);
  assert.equal(form.elements.weekly_cents.value, '25.00');
  assert.equal(form.elements.monthly_cents.value, '89.00');
  assert.equal(form.elements.commitment_months.value, '6');
  form.querySelector('[data-catalog-close]').click();
  assert.equal(writes().length, 0);
});

test('all five TEST catalog entries retain their existing fields when opened and cancelled', async t => {
  const { state, open, writes, doc } = await fixture(t);
  const plans = new JSDOM(fs.readFileSync('plans.html', 'utf8')).window.document;
  t.after(() => plans.defaultView.close());
  for (const [i, row] of state.tables.program_catalog.entries()) {
    const form = open(i);
    const f = form.elements;
    assert.equal(f.program_name.value, row.name);
    const card = doc.querySelectorAll('.program-catalog-card')[i];
    assert.equal(card.querySelector('.program-catalog-inclusions'), null);
    if (row.program_code === 'vitality-accelerator-cohort') {
      // Last published Cohort details from e5c9e1a^:plans.html.
      assert.equal(f.description.value, 'Someone who wants the 40-day Accelerator structure in a more affordable group-coaching format.');
      assert.deepEqual(f.inclusions.value.split('\n'), [
        '40-day Vitality Accelerator structure', 'Group coaching format',
        'No ongoing one-on-one time except for emergencies', 'Individual or couple enrollment', 'Up to 2 participants'
      ]);
    } else if (row.program_code === 'test-program') {
      assert.equal(f.description.value, card.querySelector('p').textContent);
      assert.equal(f.inclusions.value, '');
    } else {
      const published = plans.getElementById(row.program_code);
      assert.equal(f.description.value, published.querySelector('.ra85-best').textContent.replace(/^Best for:\s*/, '').trim());
      assert.deepEqual(f.inclusions.value.split('\n'),
        [...published.querySelectorAll('.ra85-benefits li')].map(li => li.textContent.trim()));
      assert.notEqual(f.description.value, card.querySelector('p').textContent);
    }
    assert.equal(f.program_type.value, row.program_type);
    assert.equal(f.active.value, 'true');
    assert.equal(f.commitment_months.value, String(row.default_commitment_months ?? ''));
    assert.equal(f.duration_days.value, String(row.metadata.duration_days ?? ''));
    assert.equal(f.billing.value, ['recurring', 'one_time', 'one_time', 'coach', 'coach', 'recurring'][i]);
    assert.equal(f.currency.disabled, f.billing.value !== 'one_time');
    assert.equal(f.currency.value, '');
    for (const key of ['weekly_cents', 'monthly_cents', 'one_time_cents']) {
      assert.equal(f[key].value, key in row.pricing ? (row.pricing[key] / 100).toFixed(2) : '');
      if (key in row.pricing) assert.equal(f[key].disabled, false);
    }
    form.querySelector('[data-catalog-close]').click();
  }
  assert.equal(writes().length, 0);
});

test('the program card keeps the approved offer when the catalog still contains old price text',async t=>{
  const {state,doc,emit,open,writes}=await fixture(t);
  const row=state.tables.program_catalog[0];
  row.name='Holistic Foundations · CAD 89/month';
  row.metadata.description='Pay 89 dollars monthly';
  row.metadata.inclusions=['Keep the exercise library','USD 89.00/mo'];
  emit('ra:permissions-loaded');
  await tick();
  const card=doc.querySelector('.program-catalog-card');
  assert.match(card.textContent,/Keep the exercise library/);
  assert.match(card.textContent,/\$99 a month.*\$267 for the first three months/);
  assert.doesNotMatch(card.textContent,/89/);
  const form=open(0);
  assert.equal(form.elements.description.value,row.metadata.description);
  assert.equal(form.elements.inclusions.value,row.metadata.inclusions.join('\n'));
  assert.deepEqual(writes(),[]);
});

test('Program currency is optional, chosen explicitly for a one-time price and read-only once set', async t => {
  const { state, open, doc, writes } = await fixture(t);
  const row = state.tables.program_catalog[3];
  const form = open(3);
  const f = form.elements;
  f.billing.value = 'one_time';
  f.billing.dispatchEvent(new doc.defaultView.Event('change'));
  assert.equal(f.currency.disabled, false);
  assert.deepEqual([...f.currency.options].map(option => option.value), ['', 'CAD', 'USD', 'GBP']);
  assert.equal(f.currency.value, '');
  f.one_time_cents.value = '9000';
  f.currency.value = 'CAD';
  state.overrides.staff_update_program = args => {
    row.pricing.one_time_cents = args.p_one_time_cents;
    if (args.p_currency) row.pricing.currency = args.p_currency;
    return { data: row };
  };
  form.requestSubmit();
  await tick();
  assert.equal(writes()[0].args.p_currency, 'CAD');
  assert.equal(writes()[0].args.p_one_time_cents, 900000);
  assert.match(doc.querySelectorAll('.program-catalog-card')[3].textContent, /CAD.*9,000/);
  const reopened = open(3);
  assert.equal(reopened.elements.currency.disabled, true);
  assert.match(reopened.elements.one_time_cents.closest('label').textContent, /CAD/);
  reopened.requestSubmit();
  await tick();
  assert.equal('p_currency' in writes()[1].args, false);
});

test('Switching away from a one-time price excludes a previously selected currency', async t => {
  const { open, doc, writes } = await fixture(t);
  const form = open(1);
  form.elements.currency.value = 'GBP';
  form.elements.billing.value = 'coach';
  form.elements.billing.dispatchEvent(new doc.defaultView.Event('change'));
  assert.equal(form.elements.currency.disabled, true);
  form.requestSubmit();
  await tick();
  assert.equal('p_currency' in writes()[0].args, false);
  assert.equal(writes()[0].args.p_one_time_cents, null);
});

test('public prefill is left untouched on unrelated edits and explicit clears suppress the defaults', async t => {
  const { state, open, writes } = await fixture(t);
  const row = state.tables.program_catalog[0];
  state.overrides.staff_update_program = args => {
    if (args.p_description !== null) row.metadata.description = args.p_description;
    if (args.p_inclusions !== null) row.metadata.inclusions = args.p_inclusions;
    return { data: row };
  };
  const form = open(0);
  form.elements.monthly_cents.value = '100';
  form.requestSubmit();
  await tick();
  assert.equal(writes()[0].args.p_description, null);
  assert.equal(writes()[0].args.p_inclusions, null);
  assert.deepEqual(row.metadata, { family_profiles: 5 });
  const reopened = open(0);
  reopened.elements.description.value = '';
  reopened.elements.inclusions.value = '';
  reopened.requestSubmit();
  await tick();
  const cleared = open(0);
  assert.equal(cleared.elements.description.value, '');
  assert.equal(cleared.elements.inclusions.value, '');
});

test('TEST program saves exact cents, duration, type, status and version, then reloads for reactivation', async t => {
  const { state, open, doc, writes } = await fixture(t);
  const form = open(5);
  const f = form.elements;
  f.program_name.value = 'TEST Coaching';
  f.program_type.value = 'coaching';
  f.active.value = 'false';
  f.billing.value = 'one_time';
  f.billing.dispatchEvent(new doc.defaultView.Event('change'));
  f.one_time_cents.value = '119.95';
  f.duration_days.value = '30';
  form.requestSubmit();
  assert.match(form.querySelector('[role=status]').textContent, /months or days/);
  assert.equal(writes().length, 0);
  f.commitment_months.value = '';
  let changed;
  doc.addEventListener('ra:program-catalog-changed', event => { changed = event.detail.programCode; });
  state.overrides.staff_update_program = () => {
    const row = state.tables.program_catalog[5];
    Object.assign(row, { active: false, name: 'TEST Coaching', pricing: { one_time_cents: 11995 },
      program_type: 'coaching', default_commitment_months: null, metadata: { duration_days: 30 } });
    return { data: row };
  };
  form.requestSubmit();
  form.requestSubmit();
  await tick();
  assert.deepEqual(writes().map(call => call.args), [{
    p_program_code: 'test-program', p_expected_updated_at: timestamp,
    p_description: null, p_inclusions: null,
    p_name: 'TEST Coaching', p_program_type: 'coaching', p_active: false,
    p_commitment_months: null, p_duration_days: 30,
    p_weekly_cents: null, p_monthly_cents: null, p_one_time_cents: 11995
  }]);
  assert.equal(changed, 'test-program');
  assert.equal(doc.querySelector('#program-catalog-summary strong').textContent, '5');
  assert.match(doc.querySelectorAll('.program-catalog-card')[5].textContent, /TEST Coaching.*Inactive.*\$119\.95.*30 Days/);
  assert.equal(open(5).elements.active.value, 'false');
  assert.equal(state.calls.some(call => call.table === 'program_catalog' && call.op !== 'select'), false);
});

test('TEST description and ordered inclusions round-trip as plain text, then clear explicitly', async t => {
  const { state, open, doc, writes, emit } = await fixture(t);
  const row = state.tables.program_catalog[5];
  state.overrides.staff_update_program = args => {
    if (args.p_description !== null) row.metadata.description = args.p_description;
    if (args.p_inclusions !== null) row.metadata.inclusions = args.p_inclusions;
    return { data: row };
  };
  const description = 'TEST first line\nSecond line <img src=x>';
  const items = ['Weekly check-in', 'Events & workshops', '<b>TEST</b>'];
  const form = open(5);
  form.elements.description.value = description;
  form.elements.inclusions.value = ' Weekly check-in \n\nEvents & workshops\n<b>TEST</b>\n';
  form.requestSubmit();
  await tick();
  assert.equal(writes()[0].args.p_description, description);
  assert.deepEqual(writes()[0].args.p_inclusions, items);
  state.rights.delete('programs.manage');
  emit('ra:permissions-loaded');
  await tick();
  const card = doc.querySelectorAll('.program-catalog-card')[5];
  assert.equal(card.querySelector('p').textContent, description);
  assert.deepEqual([...card.querySelectorAll('.program-catalog-inclusions li')].map(li => li.textContent), items);
  assert.equal(card.querySelector('button, img, li b'), null);
  state.rights.add('programs.manage');
  emit('ra:permissions-loaded');
  await tick();
  const reopened = open(5);
  assert.equal(reopened.elements.description.value, description);
  assert.equal(reopened.elements.inclusions.value, items.join('\n'));
  reopened.elements.description.value = '';
  reopened.elements.inclusions.value = '';
  reopened.requestSubmit();
  await tick();
  assert.equal(writes()[1].args.p_description, '');
  assert.deepEqual(writes()[1].args.p_inclusions, []);
  assert.equal(doc.querySelectorAll('.program-catalog-card')[5].querySelector('p, .program-catalog-inclusions'), null);
  const cleared = open(5);
  assert.equal(cleared.elements.description.value, '');
  assert.equal(cleared.elements.inclusions.value, '');
});

test('TEST description and inclusion limits are checked before save', async t => {
  const { open, writes } = await fixture(t);
  const form = open(5);
  const { description, inclusions } = form.elements;
  description.value = 'd'.repeat(4001);
  form.requestSubmit();
  assert.match(form.querySelector('[role=status]').textContent, /4,000/);
  description.value = 'd'.repeat(4000);
  inclusions.value = 'item\n'.repeat(51);
  form.requestSubmit();
  assert.match(form.querySelector('[role=status]').textContent, /50/);
  inclusions.value = 'i'.repeat(301);
  form.requestSubmit();
  assert.match(form.querySelector('[role=status]').textContent, /300/);
  assert.equal(writes().length, 0);
  inclusions.value = Array(50).fill('i'.repeat(300)).join('\n');
  form.requestSubmit();
  await tick();
  assert.equal(writes()[0].args.p_description.length, 4000);
  assert.equal(writes()[0].args.p_inclusions.length, 50);
  assert.equal(writes()[0].args.p_inclusions[49].length, 300);
});

test('recurring price validation preserves zero and protects against stale edits', async t => {
  const { state, open, writes } = await fixture(t);
  const form = open(5);
  form.elements.monthly_cents.value = '';
  form.requestSubmit();
  assert.equal(writes().length, 0);
  form.elements.monthly_cents.value = '9.999';
  assert.equal(form.checkValidity(), false);
  form.elements.monthly_cents.value = '0';
  state.overrides.staff_update_program = { error: { message: 'This program changed. Reload it before saving.' } };
  form.requestSubmit();
  await tick();
  assert.equal(writes()[0].args.p_monthly_cents, 0);
  assert.match(form.querySelector('[role=status]').textContent, /Reload/);
  assert.equal(form.querySelector('[type=submit]').disabled, false);
});

test('only programs.manage exposes the editor and reset or revocation removes it', async t => {
  const { state, doc, open, emit, writes } = await fixture(t, false);
  assert.ok(state.rights.has('learning.manage'));
  assert.equal(doc.querySelector('.program-catalog-card button'), null);
  state.rights.add('programs.manage');
  state.rights.delete('learning.manage');
  emit('ra:permissions-loaded');
  await tick();
  const form = open(5);
  state.rights.delete('programs.manage');
  emit('ra:permissions-loaded');
  form.requestSubmit();
  await tick();
  assert.equal(writes().length, 0);
  assert.equal(doc.querySelector('.program-catalog-card button, #program-catalog-form'), null);
  state.rights.add('programs.manage');
  emit('ra:permissions-loaded');
  await tick();
  open(5);
  emit('ra:staff-access-reset');
  assert.equal(doc.querySelector('.program-catalog-card, #program-catalog-form'), null);
});

test('Staff & Access renders the new permission with inherited Owner and Coach defaults', async t => {
  const { state, doc, emit } = await fixture(t);
  state.tables.admin_staff_access_directory = ['owner', 'coach'].map(role => ({
    user_id: role, role, display_name: 'TEST ' + role, status: 'active', contact_scope: 'all'
  }));
  state.tables.admin_staff_permission_matrix = ['owner', 'coach'].map(role => ({
    user_id: role, permission_key: 'programs.manage', category: 'Programs',
    label: 'Manage Programs', role_default_allowed: role === 'owner', override_allowed: null
  }));
  doc.defaultView.eval(read('portal-staff-access.js'));
  emit('ra:permissions-loaded');
  await tick();
  for (const [index, expected] of ['Allowed', 'Denied'].entries()) {
    doc.querySelectorAll('.staff-access-actions button:last-child')[index].click();
    await tick();
    const permission = doc.querySelector('.staff-permission-row');
    assert.equal(permission.querySelector('strong').textContent, 'Manage Programs');
    assert.equal(permission.querySelector('select').value, 'inherit');
    assert.equal(permission.querySelector('.staff-permission-default').textContent, 'Role default: ' + expected);
  }
});
