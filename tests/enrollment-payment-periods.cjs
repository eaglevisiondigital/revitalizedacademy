'use strict';
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const path = require('node:path');
const {test} = require('node:test');
const {JSDOM} = require('jsdom');

const root = path.resolve(process.env.RVA_PAYMENT_BROWSER_ROOT || path.join(__dirname, '..'));
const read = file => readFileSync(path.join(root, file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const tiers = [
  [9900, 1, '99.00/month'],
  [26700, 3, '267.00 per 3 months'],
  [47400, 6, '474.00 per 6 months'],
  [82800, 12, '828.00 per 12 months'],
];

test('onboarding uses the full period price, distinct from the minimum commitment', async t => {
  const {window} = new JSDOM(read('member/onboarding/index.html'), {
    url: 'https://fixture.invalid/member/onboarding/', runScripts: 'outside-only',
  });
  t.after(() => window.close());
  // The signed HHL test record's card projection has no interval or plan
  // identifier. The checkout flow also has a legacy 89 × 3 monthly option.
  const quarterly = 'CAD 267.00 / 3 months · CA$89.00/month equivalent';
  const cases = [
    [{amount_cents: 9900, commitment_months: 1}, 'CAD 99.00 / month', 'monthly'],
    [{amount_cents: 10000}, 'CAD 100.00 / month', 'monthly'],
    [{amount_cents: 26700, commitment_months: 3}, quarterly, 'quarterly'],
    [{amount_cents: 26700, billing_interval_months: 1}, quarterly, 'quarterly'],
    [{amount_cents: 26700, billing_interval_months: '3'}, quarterly, 'quarterly'],
    [{amount_cents: 47400}, 'CAD 474.00 / 6 months · CA$79.00/month equivalent', '6-month'],
    [{amount_cents: 82800}, 'CAD 828.00 / 12 months · CA$69.00/month equivalent', 'annual'],
    [{amount_cents: 94800, billing_choice: 'one_time'}, 'CAD 948.00 / 12 months · CA$79.00/month equivalent. One payment, no automatic renewal.', null],
    [{amount_cents: 8900, commitment_months: 3}, 'CAD 89.00 / month', 'monthly'],
    [{amount_cents: 26700, currency: 'USD'}, 'USD 267.00 / 3 months · US$89.00/month equivalent', 'quarterly'],
    [{amount_cents: 26700, program_code: 'other'}, 'CAD 267.00', ''],
    [{amount_cents: 26700, billing_choice: 'one_time', coverage_months: 3}, 'CAD 267.00 pay in full for 3 months', null],
    [{amount_cents: 54000, billing_interval_months: 4}, 'CAD 540.00 / 4 months · CA$135.00/month equivalent', '4-month'],
  ];
  const enrollments = cases.map(([terms]) => ({
    program_code: 'holistic-foundations', program_name: 'Test enrollment', currency: 'CAD',
    activation_id: 'test-enrollment', payment_url: '/pay/' + 'p'.repeat(43), payment_status: 'pending',
    billing_choice: 'monthly', payment_satisfied: false, requirements_complete: false, ...terms,
  }));
  const user = {id: 'test', email: 'member@example.invalid', email_confirmed_at: '2026-01-01'};
  window.RVA_ENV = {appOrigin: window.location.origin};
  window.supabase = {createClient: () => ({
    auth: {getUser: async () => ({data: {user}}), onAuthStateChange() {}},
    rpc: async name => ({data: name === 'my_onboarding_context' ? {enrollments, agreements: [], full_access: false} : []}),
  })};
  window.eval(read('member/onboarding/onboarding.js'));
  await tick();
  const cards = window.document.querySelectorAll('#enrollments article');
  assert.equal(cards.length, cases.length);
  cards.forEach((card, i) => {
    assert.equal(card.querySelector('p').textContent.replace(/\u00a0/g, ' '), cases[i][1]);
    const cadence = cases[i][2];
    if (cadence === null) assert.doesNotMatch(card.textContent, /checkout link|billing terms/i);
    else assert.equal(card.lastElementChild.textContent,
      'Your checkout link shows the first payment and ' + (cadence ? cadence + ' ' : '') + 'billing terms.');
    if (cadence !== 'monthly') assert.doesNotMatch(card.textContent, /monthly billing terms|267\.00\s*\/\s*month/i);
    assert.match(card.textContent, /Payment Required/);
  });
});

for (const [cents, months, label, legacy] of [...tiers, [...tiers[1], 'missing'], [...tiers[1], 'defaulted']]) {
  test('checkout quotes CAD ' + label + (legacy ? ' with ' + legacy + ' interval' : ' and matches consent'), async t => {
    const {window} = new JSDOM(read('pay/index.html'), {
      url: 'https://fixture.invalid/pay/' + 'a'.repeat(43), runScripts: 'outside-only',
    });
    t.after(() => window.close());
    const summary = {
      product: 'program_plan', currency: 'CAD', merchant_route: 'CA_NMI', plan: 'monthly',
      status: 'pending', recurring_state: 'not_started', paid_cents: 0, scheduled_cents: cents,
      contract_total_cents: null, monthly_amount_cents: cents, billing_interval_months: months,
      minimum_commitment_months: months, minimum_contract_amount_cents: cents,
      schedule: [{number: 1, amount_cents: cents, due_at: '2020-01-01', status: 'pending'}],
    };
    const requests = [];
    if (legacy === 'missing') delete summary.billing_interval_months;
    if (legacy === 'defaulted') summary.billing_interval_months = 1;
    window.fetch = async url => {
      requests.push(url);
      return {ok: true, json: async () => summary};
    };
    window.eval(read('pay/payment.js'));
    await tick();
    const el = id => window.document.getElementById(id);
    assert.equal(el('payment-totals').querySelectorAll('dd')[1].textContent, 'CAD ' + label);
    const frequency = months === 1 ? 'each month' : 'every ' + months + ' months';
    assert.ok(el('payment-recurring-consent').textContent.includes(frequency));
    el('consent').checked = true;
    el('payment-begin').click();
    await tick();
    assert.match(el('payment-status').textContent, /Authorize secure card storage/);
    if (months > 1) assert.doesNotMatch(el('payment-details').textContent + el('payment-status').textContent, /monthly|\/\s*month|each month/i);
    assert.deepEqual(requests, ['/api/payments/summary']);
  });
}
