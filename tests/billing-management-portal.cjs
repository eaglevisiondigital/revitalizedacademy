const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const test = require('node:test');
const {JSDOM} = require('jsdom');

const tick = () => new Promise(resolve => setImmediate(resolve));
const html = readFileSync('portal/index.html', 'utf8');
const origin = 'https://billing-preview.example.test';
const setupLink = origin + '/pay/subscription/#' + 'x'.repeat(43);

function fixture(t, {finance = true, refundReview = false} = {}) {
  const {window} = new JSDOM(html, {runScripts: 'outside-only', url: origin + '/portal/'});
  t.after(() => window.close());
  const document = window.document;
  const el = id => document.getElementById(id);
  const data = {finance, plans: [], subscriptions: [], requests: [], reads: []};
  data.memberships = [{id: 'membership', program_code: 'test', status: 'active'}];
  const staffSession = {userId: 'test-staff', epoch: 0};
  const db = {
    auth: {getSession: async () => ({data: {session: {user: {id: 'test-staff'}, access_token: 'test-token'}}})},
    async rpc(name, body) {
      assert.equal(name, 'staff_billing_subscription_list');
      data.reads.push({name, body});
      return {data: data.subscriptions};
    },
    from(name) {
      data.reads.push({name});
      const filters = {};
      let write = null;
      let method = null;
      const result = () => {
        if (name === 'program_catalog') return {data: [{program_code: 'test', name: 'Test program', active: true}]};
        if (name === 'client_memberships') {
          assert.ok(filters.primary_contact_id);
          return {data: data.memberships};
        }
        assert.equal(name, 'billing_plans');
        if (method === 'insert') {
          assert.equal(write.currency, 'CAD');
          assert.equal(write.amount_cents, 7900);
          data.plans.push({id: 'plan', ...write});
          return {data: {id: 'plan'}};
        }
        if (method === 'update') {
          assert.equal(filters.id, 'plan');
          Object.assign(data.plans[0], write);
          return {data: {id: 'plan'}};
        }
        if (filters.active === true && data.catalogRead) return data.catalogRead(filters);
        return {data: data.plans.filter(plan => filters.active === undefined ||
          (plan.active && plan.currency === filters.currency && filters.billing_interval.includes(plan.billing_interval)))};
      };
      const query = {
        select: fields => { filters.fields = fields; return query; },
        order: () => query,
        in: (column, values) => { filters[column] = values; return query; },
        eq: (column, value) => { filters[column] = value; return query; },
        insert: value => { write = value; method = 'insert'; return query; },
        update: value => { write = value; method = 'update'; return query; },
        then: resolve => resolve(result()),
        maybeSingle: async () => result(),
        single: async () => result(),
      };
      return query;
    },
  };
  const sessionCurrent = session => session === staffSession;
  window.RA_PORTAL = {
    authClient: db,
    hasPermission: key => ['finance.manage', 'finance.view'].includes(key) && data.finance,
    captureStaffSession: () => staffSession,
    isStaffSessionCurrent: sessionCurrent,
    createAuthenticatedTaskGuard() {
      let generation = 0;
      return {
        begin: () => ++generation,
        cancel: () => generation++,
        current: value => value === generation,
      };
    },
    formatDate: value => String(value),
    titleCase: value => value.replaceAll('_', ' ').replace(/\b\w/g, letter => letter.toUpperCase()),
    showStatus(target, value) { target.textContent = value; },
  };
  window.fetch = async (path, init) => {
    assert.equal(init.headers.Authorization, 'Bearer test-token');
    data.requests.push({path, body: init.body && JSON.parse(init.body)});
    if (path === '/api/billing-subscriptions/staff-charge-due') {
      return {ok: true, json: async () => ({status: 'succeeded'})};
    }
    if (path === '/api/billing-subscriptions/staff-refund') {
      const {subscription_id, contact_id, attempt_id, reason} = JSON.parse(init.body);
      const subscription = data.subscriptions.find(row => row.subscription_id === subscription_id && row.contact_id === contact_id);
      const payment = subscription.payments.find(row => row.attempt_id === attempt_id && row.can_refund);
      payment.can_refund = refundReview;
      payment.refunds.push({
        status: refundReview ? 'review' : 'succeeded', amount_cents: payment.amount_cents,
        issued_by_name: 'Test staff', issued_at: '2026-12-14', reason,
      });
      return refundReview ? {ok: false, status: 503, json: async () => ({error: 'provider_response_uncertain'})}
        : {ok: true, json: async () => ({status: 'succeeded'})};
    }
    assert.equal(path, '/api/billing-subscriptions/staff-assign');
    data.subscriptions = [{
      subscription_id: 'subscription', membership_id: 'membership', contact_id: 'contact',
      billing_plan_id: 'plan', billing_plan_name: 'Preview CAD plan', amount_cents: 7900,
      currency: 'CAD', billing_interval: 'monthly', interval_count: 1, managed: true, can_link: true,
      status: 'pending', client_name: 'TEST Client',
    }];
    const subscription = structuredClone(data.subscriptions[0]);
    await data.hold;
    return {ok: true, json: async () => ({subscription, url: data.setupLink || setupLink})};
  };
  for (const script of ['portal-billing.js', 'portal-client-billing.js']) {
    window.eval(readFileSync('portal/' + script, 'utf8'));
  }
  const event = (name, detail) => document.dispatchEvent(new window.CustomEvent(name, {detail}));
  const submit = id => el(id).dispatchEvent(new window.Event('submit', {bubbles: true, cancelable: true}));
  return {data, document, el, event, submit};
}

test('a CAD plan appears in Subscriptions and Manage Billing without any provider controls', async t => {
  const {data, document, el, event, submit} = fixture(t);
  event('ra:permissions-loaded');
  await tick();
  el('billing-new-plan').click();
  el('billing-plan-name').value = 'Preview CAD plan';
  el('billing-plan-amount').value = '79';
  el('billing-plan-program').value = 'test';
  submit('billing-plan-form');
  await tick();
  assert.match(el('billing-plan-list').textContent, /Preview CAD plan/);
  assert.match(el('billing-plan-list').textContent, /CAD.*79/);

  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  await tick();
  assert.match(el('client-billing-plan').options[1].textContent, /Preview CAD plan/);
  assert.deepEqual(data.requests, []);
  assert.equal(el('client-billing-connection'), null);
  assert.equal(document.querySelectorAll('#client-billing-summary').length, 1);
  assert.doesNotMatch(el('client-billing-modal').textContent, /Provider customer ID|Provider subscription ID|NMI/);

  el('client-billing-plan').value = 'plan';
  submit('client-billing-form');
  await tick();
  const assignment = data.requests.at(-1);
  assert.deepEqual(assignment.body, {membership_id: 'membership', billing_plan_id: 'plan'});
  assert.equal(el('client-billing-actions').querySelector('input').value, setupLink);
  assert.match(el('client-billing-form-status').textContent, /Subscription saved.*No payment was taken/);
  const checkout = el('client-billing-actions').querySelector('a');
  assert.equal(checkout.href, setupLink);
  assert.equal(checkout.rel, 'noopener noreferrer');
  assert.equal(checkout.target, '_blank');
  assert.match(el('client-billing-summary').textContent, /Not scheduled/);
  assert.match(el('billing-operations-list').textContent, /TEST Client/);
  assert.match(el('client-billing-subscription-status').textContent, /Pending payment setup/);

  const subscription = data.subscriptions[0];
  checkout.addEventListener('click', event => event.preventDefault());
  checkout.click();
  Object.assign(subscription, {status: 'active', can_link: false, next_charge_at: '2026-12-15'});
  document.defaultView.dispatchEvent(new document.defaultView.Event('focus'));
  await tick();
  assert.match(el('client-billing-form-status').textContent, /paid invoice/);
  assert.equal(el('client-billing-actions').querySelector('input'), null);
  assert.equal(el('client-billing-subscription-status').textContent, 'Active');

  Object.assign(subscription, {
    status: 'past_due', can_retry: true, next_charge_at: '2026-12-15', last_failure_at: '2026-12-12',
    failure_category: 'payment_declined',
  });
  el('billing-plan-list').querySelector('button').click();
  el('billing-plan-amount').value = '99';
  submit('billing-plan-form');
  await tick();
  assert.match(el('billing-plan-list').textContent, /CAD.*99/);
  assert.match(el('client-billing-summary').textContent, /CAD.*79/);
  assert.match(el('billing-operations-list').textContent, /Card declined/);
  assert.match(el('client-billing-failure').textContent, /Card declined.*2026-12-12/);
});

test('a second membership is independently selectable and a due charge needs explicit confirmation', async t => {
  const {data, document, el, event} = fixture(t);
  data.memberships.unshift({id: 'no-plan', program_code: 'another-program', status: 'active'});
  addPaidSubscription(data);
  Object.assign(data.subscriptions[0], {can_external: true, can_pause: true, next_charge_at: '2026-01-01'});
  data.subscriptions[0].payments.push({method: 'external', amount_cents: 7900, method_note: 'Cash',
    occurred_at: '2026-01-01', can_refund: false});
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  const select = el('client-billing-section').querySelector('select');
  assert.equal(select.value, 'no-plan');
  select.value = 'membership';
  select.dispatchEvent(new document.defaultView.Event('change'));
  el('client-billing-manage').click();
  const charge = [...el('client-billing-actions').querySelectorAll('button')].find(button => /Charge .*now/.test(button.textContent));
  const history = el('client-billing-actions').querySelector('.client-billing-history');
  assert.match(history.textContent, /External payment.*Cash/);
  assert.equal(history.querySelectorAll('button').length, 1);
  document.defaultView.confirm = () => false;
  charge.click();
  assert.deepEqual(data.requests, []);
  document.defaultView.confirm = () => true;
  charge.click();
  charge.click();
  await tick();
  assert.deepEqual(data.requests, [{path: '/api/billing-subscriptions/staff-charge-due', body: {subscription_id: 'subscription'}}]);
  assert.equal(select.value, 'membership');
  event('ra:staff-access-reset');
  assert.equal(select.isConnected, false);
  assert.equal(select.options.length, 0);
});

function addPaidSubscription(data) {
  data.subscriptions.push({
    subscription_id: 'subscription', membership_id: 'membership', contact_id: 'contact',
    billing_plan_id: 'plan', billing_plan_name: 'Preview CAD plan', amount_cents: 7900,
    currency: 'CAD', billing_interval: 'monthly', interval_count: 1, managed: true, status: 'active',
    payments: [
      {attempt_id: 'paid-attempt', amount_cents: 7900, occurred_at: '2026-12-13', can_refund: true, refunds: []},
      {attempt_id: 'no-refund', amount_cents: 4900, occurred_at: '2026-12-12', can_refund: false, refunds: []},
    ],
  });
}

test('cancelled managed history keeps TEST simulations visible without a refund action even with a stale flag', async t => {
  const {data, el, event, document} = fixture(t);
  document.defaultView.RVA_PUBLIC_CONFIG = {managedBillingOnly: true};
  data.memberships[0].status = 'cancelled';
  addPaidSubscription(data);
  const subscription = data.subscriptions[0];
  subscription.status = 'cancelled';
  subscription.payments = [
    {method: 'simulation', amount_cents: 9900, occurred_at: '2026-12-20', can_refund: false},
    {method: 'simulation', amount_cents: 9900, occurred_at: '2026-12-19', can_refund: true, attempt_id: 'stale'},
    subscription.payments[0],
  ];
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = el('client-billing-actions').querySelector('.client-billing-history');
  const rows = history.querySelectorAll('li');
  assert.equal(rows.length, 3);
  for (const row of [rows[0], rows[1]]) {
    assert.match(row.textContent, /TEST simulation.*CAD.*99/);
    assert.doesNotMatch(row.textContent, /charge|refund|void/i);
    assert.equal(row.querySelector('button'), null);
  }
  assert.equal(rows[2].querySelector('button').textContent, 'Refund');
  assert.equal(el('client-billing-refund-form'), null);
  assert.deepEqual(data.requests, []);
});

test('finance staff records a full refund from the scoped charge and sees both audit entries', async t => {
  const {data, el, event, submit, document} = fixture(t);
  let refreshes = 0;
  document.addEventListener('ra:billing-subscription-saved', () => refreshes++);
  addPaidSubscription(data);
  event('ra:contact-opened', {contactId: 'different-contact'});
  await tick();
  el('client-billing-manage').click();
  assert.equal(el('client-billing-actions').querySelector('.client-billing-history'), null);
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = () => el('client-billing-actions').querySelector('.client-billing-history');
  assert.match(history().textContent, /Charge.*CAD.*79.*2026-12-13/);
  assert.equal(history().querySelectorAll('button').length, 1);
  history().querySelector('button').click();
  const form = el('client-billing-refund-form');
  assert.match(form.textContent, /Issue full refund/);
  const reason = form.querySelector('textarea');
  reason.value = ' ';
  submit(form.id);
  assert.match(el('client-billing-form-status').textContent, /refund reason/);
  assert.deepEqual(data.requests, []);

  reason.value = 'Preview acceptance <test>';
  submit(form.id);
  submit(form.id);
  await tick();
  assert.deepEqual(data.requests, [{
    path: '/api/billing-subscriptions/staff-refund',
    body: {contact_id: 'contact', subscription_id: 'subscription', attempt_id: 'paid-attempt', reason: 'Preview acceptance <test>'},
  }]);
  assert.equal(el(form.id), null);
  assert.equal(refreshes, 1);
  assert.match(el('client-billing-form-status').textContent, /Full refund recorded/);
  assert.match(history().textContent, /Charge.*CAD.*79.*Refund.*Refunded.*CAD.*79.*2026-12-14.*Test staff/);
  assert.match(history().textContent, /Preview acceptance <test>/);
  assert.equal(history().querySelector('test'), null);
  assert.equal(history().querySelector('button'), null);

  data.finance = false;
  event('ra:staff-access-reset');
  assert.equal(history(), null);
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
});

test('an uncertain refund refreshes the attempt and displays review instead of allowing a duplicate', async t => {
  const {data, el, event, submit} = fixture(t, {refundReview: true});
  addPaidSubscription(data);
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = () => el('client-billing-actions').querySelector('.client-billing-history');
  history().querySelector('button').click();
  const form = el('client-billing-refund-form');
  form.querySelector('textarea').value = 'Preview refund review';
  submit(form.id);
  await tick();
  assert.match(el('client-billing-form-status').textContent, /Refund status could not be confirmed/);
  assert.match(history().textContent, /Refund.*Needs review.*Test staff/);
  assert.equal(history().querySelector('button'), null);
  assert.equal(data.requests.length, 1);
});

test('a coach cannot trigger billing loads by opening the client record or dispatching permissions updates', async t => {
  const {data, el, event} = fixture(t, {finance: false});
  event('ra:permissions-loaded');
  event('ra:contact-opened', {contactId: 'contact'});
  el('client-billing-manage').click();
  await tick();
  assert.deepEqual(data.reads, []);
  assert.deepEqual(data.requests, []);
  assert.ok(el('billing-operations-panel').classList.contains('hidden'));
  assert.ok(el('client-billing-section').classList.contains('hidden'));
});

test('the client approves the displayed schedule before opening sandbox-only hosted fields', async t => {
  const {window} = new JSDOM(readFileSync('pay/subscription/index.html', 'utf8'), {runScripts: 'outside-only', url: setupLink});
  t.after(() => window.close());
  const el = id => window.document.getElementById('subscription-payment-' + id);
  const initial = {billing_plan_name: 'Monthly plan', amount_cents: 7900, interval_count: 1,
    status: 'pending', can_pay: true};
  let mode = 'live', complete, card, closed = false;
  window.RVANmiCard = {
    mount(container, config, actions) {
      card = actions;
      return () => { closed = true; };
    },
  };
  window.fetch = async (path, init) => {
    const data = JSON.parse(init.body);
    assert.equal(data.token, new URL(setupLink).hash.slice(1));
    switch (path) {
      case '/api/billing-subscriptions/summary': return Response.json(initial);
      case '/api/billing-subscriptions/checkout': return Response.json({mode});
      case '/api/billing-subscriptions/complete':
        complete = data;
        return Response.json({...initial, can_pay: false, status: 'active', next_charge_at: '2027-01-01'});
      default: assert.fail(path);
    }
  };
  window.eval(readFileSync('pay/subscription/checkout.js', 'utf8'));
  await tick();
  assert.equal(window.location.hash, '');
  assert.match(el('consent-text').textContent, /79.00 CAD today and automatically each month/);
  assert.equal(el('start').disabled, true);
  el('consent').click();
  el('start').click();
  await tick();
  assert.equal(card, undefined);
  assert.match(el('status').textContent, /unavailable/);
  mode = 'sandbox';
  el('start').click();
  await tick();
  await card.onToken('synthetic-checkout-token');
  assert.deepEqual(complete, {token: new URL(setupLink).hash.slice(1), payment_token: 'synthetic-checkout-token',
    recurring_consent: true, consent_cents: 7900, consent_interval_months: 1});
  assert.equal(closed, true);
  assert.match(el('status').textContent, /payment was received/);
  assert.equal(el('start').hidden, true);
});

test('empty active plan list disables assignment and offers finance staff plan setup', async t => {
  const {data, el, event, submit} = fixture(t);
  data.plans = [{id: 'retired', active: false}, {id: 'different', active: true, program_code: 'other'}];
  event('ra:contact-opened', {contact: {id: 'contact'}});
  await tick();
  assert.match(el('client-billing-status').textContent, /No active billing plans/);
  el('client-billing-manage').click();
  await tick();
  assert.ok(el('client-billing-plan').disabled);
  assert.ok(el('client-billing-submit').disabled);
  assert.match(el('client-billing-plan').textContent, /No active billing plans/);
  submit('client-billing-form');
  assert.equal(data.requests.length, 0);
  el('client-billing-actions').querySelector('button').click();
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
  assert.equal(el('billing-plan-modal').getAttribute('aria-hidden'), 'false');
});

test('a catalog activated after opening the contact fills the dropdown without a page reload', async t => {
  const {data, el, event, submit} = fixture(t);
  data.memberships[0].program_code = 'holistic-foundations';
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  const plan = (id, name, amount_cents, interval_count = 1, program_code = null) => ({
    id, plan_key:id, name, currency:'CAD', active:true, amount_cents, program_code,
    billing_interval:interval_count === 1 ? 'monthly' : 'custom', interval_count,
  });
  data.plans = [
    plan('rva_coaching_monthly', 'Monthly Coaching Membership', 9900), plan('flex', 'Flex', 10000),
    plan('quarterly', '3-Month', 26700, 3), plan('semiannual', '6-Month', 47400, 6),
    plan('annual', 'Annual', 82800, 12), plan('established', 'Established Member Annual', 94800, 12, 'holistic-foundations'),
    plan('other', 'Other program', 123, 1, 'other'),
    {...plan('inactive', 'Inactive', 123), active:false},
    {...plan('foreign', 'Other currency', 123), currency:'USD'},
    {...plan('unsupported', 'Unsupported', 123), billing_interval:'weekly'},
  ];
  const select = el('client-billing-plan');
  let refreshed = 0;
  select.addEventListener('ra:billing-plans-refreshed', () => refreshed++);
  el('client-billing-manage').click();
  assert.equal(select.getAttribute('aria-busy'), 'true');
  assert.ok(select.disabled);
  submit('client-billing-form');
  await tick();
  assert.equal(refreshed, 1);
  assert.ok(!select.hasAttribute('aria-busy'));
  assert.equal(select.disabled, false);
  assert.equal(el('client-billing-submit').disabled, false);
  assert.equal(el('client-billing-status').textContent, '');
  assert.equal(select.value, '');
  assert.equal(select.options.length, 7);
  for (const [index, row] of data.plans.slice(0, 6).entries()) {
    const option = select.options[index + 1];
    assert.equal(option.value, row.id);
    assert.ok(option.textContent.includes(row.name));
    assert.ok(option.textContent.includes(String(row.amount_cents / 100)));
    assert.equal(option.dataset.planCode, index === 0 ? 'rva_coaching_monthly' : undefined);
  }
  assert.deepEqual(data.requests, []);
});

test('catalog load failures never prompt a duplicate plan, and closed dialogs ignore late responses', async t => {
  const {data, el, event, document} = fixture(t);
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  const select = el('client-billing-plan');
  const open = () => el('client-billing-manage').click();
  const close = () => document.querySelector('button[data-client-billing-close]').click();
  data.catalogRead = () => ({error: {message: 'test failure'}});
  open();
  await tick();
  assert.match(el('client-billing-form-status').textContent, /Could not load billing plans/);
  assert.equal(el('client-billing-actions').querySelector('button'), null);
  assert.ok(select.disabled);
  close();
  let finish;
  data.catalogRead = () => new Promise(resolve => { finish = resolve; });
  open();
  await tick();
  close();
  const row = {name:'Monthly Coaching Membership', id:'correct', plan_key:'rva_coaching_monthly', currency:'CAD',
    billing_interval:'monthly', interval_count:1, amount_cents:9900};
  let fields;
  data.catalogRead = filters => { fields = filters.fields; return {data:[{...row, id:'repriced', amount_cents:7900}]}; };
  open();
  await tick();
  assert.ok(fields.split(',').includes('plan_key'));
  finish({data:[row]});
  await tick();
  assert.equal(select.options[1].value, 'repriced');
  assert.equal(select.options[1].dataset.planCode, undefined);
  assert.deepEqual(data.requests, []);
});

test('the coaching action selects the exact monthly catalog row after a delayed refresh and leaves assignment to staff', async t => {
  const {data, document, el, event} = fixture(t);
  const win = document.defaultView;
  win.RVA_ENV = {environment:'staging', paymentMode:'synthetic', allowedOrigins:[origin]};
  win.RVA_PUBLIC_CONFIG = {managedBillingOnly:true};
  win.eval(readFileSync('portal/portal-coaching-membership.js', 'utf8'));
  event('ra:contact-opened', {contact:{id:'contact', country:'CA', state:'ON'}});
  await tick();
  const monthly = {id:'monthly', plan_key:'rva_coaching_monthly', name:'Monthly Coaching Membership',
    amount_cents:9900, currency:'CAD', billing_interval:'monthly', interval_count:1, active:true};
  data.plans.push({...monthly, id:'same-name', plan_key:'custom'}, monthly);
  el('coaching-membership-create').click();
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'false');
  assert.equal(el('client-billing-plan').value, '');
  await tick();
  assert.equal(el('client-billing-plan').value, 'monthly');
  assert.equal(document.activeElement, el('client-billing-plan'));
  assert.equal(el('client-billing-submit').disabled, false);
  assert.deepEqual(data.requests, []);
});

test('preview assignment refuses unverified mode and labels the verified setup link before use', async t => {
  const {document, data, el, event, submit} = fixture(t);
  const win = document.defaultView;
  win.RVA_PUBLIC_CONFIG = {managedBillingOnly:true};
  data.plans.push({id:'plan', active:true, name:'Preview CAD plan', amount_cents:7900, currency:'CAD',
    billing_interval:'monthly', interval_count:1});
  const send = win.fetch;
  let checkout = 'live';
  win.fetch = async (url, init) => url.endsWith('/staff-checkout-safety') ? Response.json({checkout}) : send(url, init);
  event('ra:contact-opened', {contactId:'contact'});
  await tick();
  el('client-billing-manage').click();
  el('client-billing-plan').value = 'plan';
  submit('client-billing-form');
  await tick();
  const actions = el('client-billing-actions');
  assert.equal(actions.querySelector('a,input'), null);
  assert.deepEqual(data.requests, []);
  assert.match(el('client-billing-form-status').textContent, /TEST mode could not be verified/);
  checkout = 'test';
  submit('client-billing-form');
  await tick();
  assert.equal(data.requests.length, 1);
  assert.equal(actions.querySelector('a').href, setupLink);
  assert.match(actions.querySelector('a').textContent, /^TEST/);
  assert.match(actions.querySelector('label').textContent, /^TEST/);
  assert.match(actions.querySelector('button').textContent, /^TEST/);
});

test('a preview setup action starts disabled and cannot reuse earlier TEST evidence to rotate a link', async t => {
  const {document, data, el, event} = fixture(t);
  const win = document.defaultView;
  win.RVA_ENV = {paymentMode:'synthetic'};
  addPaidSubscription(data);
  Object.assign(data.subscriptions[0], {can_link:true, status:'pending', payments:[]});
  let checkout = 'test';
  const send = win.fetch;
  win.fetch = async (url, init) => url.endsWith('/staff-checkout-safety') ? Response.json({checkout}) : send(url, init);
  event('ra:contact-opened', {contactId:'contact'});
  await tick();
  el('client-billing-manage').click();
  const actions = el('client-billing-actions');
  const button = () => actions.querySelector('button');
  assert.ok(button().disabled);
  await tick();
  assert.match(button().textContent, /^TEST/);
  assert.equal(button().disabled, false);
  checkout = undefined;
  button().click();
  await tick();
  assert.ok(button().disabled);
  assert.equal(actions.querySelector('a,input'), null);
  assert.deepEqual(data.requests, []);
});

test('a mode change while saving keeps the assigned plan but withholds the checkout link', async t => {
  const {document, data, el, event, submit} = fixture(t);
  const win = document.defaultView;
  win.RVA_PUBLIC_CONFIG = {paymentMode:'synthetic'};
  data.plans.push({id:'plan', active:true, name:'Preview CAD plan', amount_cents:7900, currency:'CAD',
    billing_interval:'monthly', interval_count:1});
  const modes = ['test', 'live'];
  const send = win.fetch;
  win.fetch = async (url, init) => url.endsWith('/staff-checkout-safety')
    ? Response.json({checkout:modes.shift()}) : send(url, init);
  event('ra:contact-opened', {contactId:'contact'});
  await tick();
  el('client-billing-manage').click();
  el('client-billing-plan').value = 'plan';
  submit('client-billing-form');
  await tick();
  assert.equal(data.requests.length, 1);
  assert.equal(modes.length, 0);
  assert.match(el('client-billing-form-status').textContent, /Subscription saved.*Checkout is disabled/);
  assert.equal(el('client-billing-actions').querySelector('a,input'), null);
  assert.ok(el('client-billing-actions').querySelector('button').disabled);
});

async function startAssignment(t) {
  const context = fixture(t);
  const {data, el, event, submit} = context;
  data.plans.push({id: 'plan', active: true, name: 'Preview CAD plan', amount_cents: 7900, currency: 'CAD',
    billing_interval: 'monthly', interval_count: 1});
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  el('client-billing-plan').value = 'plan';
  let finish;
  data.hold = new Promise(resolve => { finish = resolve; });
  submit('client-billing-form');
  submit('client-billing-form');
  await tick();
  assert.ok(el('client-billing-submit').disabled);
  assert.equal(data.requests.length, 1);
  assert.equal(el('client-billing-actions').querySelector('input'), null);
  return {...context, finish};
}

test('assignment checks the saved plan snapshot before displaying confirmation or a private setup link', async t => {
  const {data, el, finish} = await startAssignment(t);
  data.subscriptions[0].amount_cents += 1;
  finish();
  await tick();
  assert.match(el('client-billing-status').textContent, /could not be verified/);
  assert.ok(el('client-billing-manage').disabled);
  assert.equal(el('client-billing-actions').querySelector('input'), null);
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
});

test('a verified assignment still rejects a setup URL containing an unexpected query string', async t => {
  const {data, el, finish} = await startAssignment(t);
  data.setupLink = setupLink.replace('#', '?untrusted=1#');
  finish();
  await tick();
  assert.match(el('client-billing-form-status').textContent, /link unavailable/);
  assert.equal(el('client-billing-actions').querySelector('a'), null);
});

test('reset during assignment prevents an old link or readback from repopulating billing', async t => {
  const {data, el, event, finish} = await startAssignment(t);
  const readCount = data.reads.length;
  event('ra:identity-reset');
  finish();
  await tick();
  assert.equal(data.reads.length, readCount);
  assert.equal(el('client-billing-actions').textContent, '');
  assert.equal(el('client-billing-summary').textContent, '');
  assert.equal(el('client-billing-modal').getAttribute('aria-hidden'), 'true');
});

test('both finance permissions are required and a late read cannot overwrite another contact', async t => {
  const {data, document, el, event} = fixture(t);
  const portal = document.defaultView.RA_PORTAL;
  portal.hasPermission = key => key === 'finance.manage';
  event('ra:contact-opened', {contactId: 'one'});
  await tick();
  assert.equal(data.reads.length, 0);
  portal.hasPermission = () => true;
  let finish;
  portal.authClient.rpc = async (_, body) => body.p_contact === 'one'
    ? new Promise(resolve => { finish = resolve; }) : {data: []};
  event('ra:contact-opened', {contactId: 'one'});
  await tick();
  data.memberships = [];
  event('ra:contact-opened', {contactId: 'two'});
  await tick();
  finish({data: [{contact_id: 'one', membership_id: 'membership', billing_plan_name: 'Private'}]});
  await tick();
  assert.ok(el('client-billing-section').classList.contains('hidden'));
  assert.equal(el('client-billing-summary').textContent, '');
});

test('an unsuccessful refund is an attempt, and card metadata stays out of the payment history', async t => {
  const {data, el, event} = fixture(t);
  addPaidSubscription(data);
  Object.assign(data.subscriptions[0].payments[0], {method_note: 'private-reference',
    refunds: [{status: 'failed', amount_cents: 7900, reason_category: 'declined'}]});
  event('ra:contact-opened', {contactId: 'contact'});
  await tick();
  el('client-billing-manage').click();
  const history = el('client-billing-actions').textContent;
  assert.match(history, /attempt failed in this ledger/i);
  assert.doesNotMatch(history, /declined|private-reference/i);
});

test('each preview action requires fresh scoped TEST evidence and explicit confirmation', async t => {
  const {document, data} = fixture(t);
  const win = document.defaultView;
  const check = win.RA_PORTAL.confirmTestPayment;
  const confirmations = [];
  win.confirm = message => { confirmations.push(message); return true; };
  let calls = 0;
  for (const result of ['test', 'live', undefined, 'test']) {
    win.fetch = async (url, options) => {
      calls++;
      assert.equal(url, '/api/payments/staff-checkout-safety');
      assert.equal(options.headers.Authorization, 'Bearer test-token');
      assert.deepEqual(JSON.parse(options.body), {contact_id:'contact', currency:'CAD'});
      assert.equal(options.cache, 'no-store');
      return Response.json(result ? {checkout:result} : {});
    };
    assert.equal(await check('contact', 'Refund', () => true), result === 'test');
  }
  assert.equal(calls, 4);
  assert.equal(confirmations.length, 2);
  assert.ok(confirmations.every(message => message.startsWith('TEST · No live funds.')));
  assert.equal(await check('contact', 'Charge', () => false), false);
  data.finance = false;
  assert.equal(await check('contact', 'Void', () => true), false);
  assert.equal(calls, 4);
});
