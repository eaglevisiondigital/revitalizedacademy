'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { test } = require('node:test');
const { setImmediate: settle } = require('node:timers/promises');
const { JSDOM } = require('jsdom');

const foundations = 'holistic-foundations';

function portal(t, script) {
  const read = path => readFileSync(path, 'utf8');
  const { window } = new JSDOM(read('portal/index.html'), { runScripts: 'outside-only' });
  t.after(() => window.close());
  const el = id => window.document.getElementById(id);
  const writes = [];
  const rows = {
    program_catalog: [{program_code: foundations, name: 'Holistic Foundations'}, {program_code: 'other', name: 'Other'}],
    admin_billing_overview: [],
    billing_plans: [9900, 26700, 47400, 82800].map((amount_cents, i) => ({
      program_code: foundations, id: 'plan' + i, currency: 'CAD', amount_cents,
      billing_interval: 'monthly', interval_count: [1,3,6,12][i], commitment_months: [3,3,6,12][i],
    })).concat({id: 'other', name: 'Other', program_code: 'other', billing_interval: 'monthly', amount_cents: 100}),
    client_access: {membership_id: 'member'},
    client_memberships: {id: 'member', program_code: foundations},
  };
  window.RA_PORTAL = {
    authClient: {
      from(table) {
        return {
          data: rows[table],
          select(fields) {
            if (table === 'client_memberships') assert.match(fields, /\bprogram_code\b/);
            return this;
          },
          eq() { return this; }, maybeSingle() { return this; }, order() { return this; },
          async insert(value) { writes.push(value); return {}; },
        };
      },
      async rpc(name, args) { writes.push([name, args.p_billing_plan_id]); return {}; },
    },
    hasPermission: () => true, titleCase: text => text, loadDashboard: async () => {},
    showStatus: (target, text) => { target.textContent = text; }, currentUserId: () => 'user',
  };
  window.eval(read('js/foundations-pricing.js'));
  window.eval(read('portal/' + script));
  return {
    el, rows, writes,
    async open(name) {
      window.document.dispatchEvent(new window.CustomEvent(name, {detail: {contactId: 'test',contact: {id:'test'}}}));
      await settle();
    },
    async submit(form) {
      el(form).dispatchEvent(new window.Event('submit', {cancelable: true}));
      await settle();
    },
  };
}

test('staff can read each Foundations term but cannot activate it or substitute an unrelated plan', async t => {
  const {el, rows, writes, open, submit} = portal(t, 'portal-client-billing.js');
  await open('ra:contact-opened');
  el('client-billing-manage').click();
  const select = el('client-billing-plan');
  const button = el('client-billing-form').querySelector('button[type=submit]');
  assert.ok(button.disabled && select.disabled);
  assert.match(el('client-billing-form-status').textContent, /view only/);
  const options = [...select.options].slice(1,5);
  assert.ok(options.every(o => o.disabled));
  ['99.00/month · 3-month minimum', '267.00 for 3 months paid up front', '474.00 for 6 months',
    '828.00 for 12 months'].forEach((label,i) => assert.ok(options[i].textContent.includes('CAD ' + label)));
  select.value = 'other';
  await submit('client-billing-form');
  rows.client_memberships.program_code = 'other';
  await open('ra:contact-opened');
  el('client-billing-manage').click();
  assert.ok(!button.disabled && !select.disabled);
  select.value = 'plan2';
  await submit('client-billing-form');
  assert.deepEqual(writes, []);
  select.value = 'other';
  await submit('client-billing-form');
  assert.deepEqual(writes, [['create_membership_subscription', 'other']]);
});

test('staff cannot create a replacement Foundations price but other programs are unaffected', async t => {
  const {el, writes, open, submit} = portal(t, 'portal-billing.js');
  await open('ra:permissions-loaded');
  el('billing-new-plan').click();
  const select = el('billing-plan-program');
  assert.equal(select.options[1].disabled, true);
  select.value = foundations;
  await submit('billing-plan-form');
  assert.match(el('billing-plan-status').textContent, /fixed prices/);
  assert.equal(writes.length, 0);
  select.value = 'other';
  el('billing-plan-amount').value = '12.34';
  await submit('billing-plan-form');
  assert.equal(writes[0].program_code, 'other');
  assert.equal(writes[0].amount_cents, 1234);
});
