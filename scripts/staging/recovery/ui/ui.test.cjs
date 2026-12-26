'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {JSDOM} = require('jsdom');

const text = file => readFileSync(join(__dirname, file), 'utf8');
const tick = () => new Promise(resolve => setImmediate(resolve));
const invoice_id = '00000000-0000-4000-8000-000000000001';
const prior_decline = '00000000-0000-4000-8000-000000000002';
const receipt_id = '00000000-0000-4000-8000-000000000003';
const due_at = '2026-12-01T18:30:00Z';
const failed = {id: prior_decline, invoice_id, due_at, at: due_at, status: 'declined',
  kind: 'auto', currency: 'CAD', amount_cents: 9900, last4: '1122'};
const active = {state: 'current', paid_access: true, prior_decline: null,
  next_retry_at: null, can_recover: false, can_retry: false, can_resend: false};

function page(t, role = 'member', changes = {}) {
  const route = role === 'staff' ? '/portal/membership-billing/' : '/member/billing/';
  const dom = new JSDOM(text('index.html'), {url: 'https://local.invalid' + route, runScripts: 'outside-only'});
  t.after(() => dom.window.close());
  const {window} = dom;
  const q = selector => window.document.querySelector(selector);
  const click = async selector => { q(selector).click(); await tick(); };
  const calls = [];
  const account = {role, invoice_id, due_at, prior_decline, amount_cents: 9900, currency: 'CAD',
    card: {last4: '1122', expiry: '2031-03', version: 2}, state: 'grace',
    next_retry_at: '2026-12-04T18:30:00Z', paid_access: true, history: [failed],
    can_recover: false, can_retry: true, can_resend: true, notices: [], ...changes};
  const handlers = {
    login: () => ({token: 'fixture-session'}),
    logout: () => ({ok: true}),
    status: () => account,
    paid: () => account.paid_access ? {allowed: true, resource: {title:'Fictional lesson',prompts:['A members-only question']}} : {error: 403},
    fields: () => ({gateway: 'nmi', mode: 'sandbox', tokenizationKey: 'fixture-publishable'}),
  };
  const requests = action => calls.filter(call => call.action === action).map(call => call.body);
  window.fetch = async (path, request) => {
    const action = path.replace(/^\/api\/recovery\//, '');
    const body = JSON.parse(request.body);
    calls.push({action, body, path, request});
    const result = await handlers[action](body);
    return {ok: !result.error, status: result.error || 200, json: () => result};
  };
  // jsdom has no dialog implementation and does not fetch external resources.
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  let collect;
  window.CollectJS = {
    configure(config) { collect = config; config.fieldsAvailableCallback(); },
    startPaymentRequest() {},
  };
  window.eval(text('../../../../pay/nmi-card.js'));
  window.eval(text('recovery.js'));
  const login = async () => {
    q('#email').value = 'tester@example.invalid';
    q('#password').value = 'fixture-password';
    await click('#sign-in');
  };
  const enable = async () => {
    await click('#consent');
    const script = q('script[data-tokenization-key]');
    assert.equal(script.src, 'https://secure.nmi.com/token/Collect.js');
    script.dispatchEvent(new window.Event('load'));
    await tick();
    assert.deepEqual(Object.keys(collect.fields), ['ccnumber', 'ccexp', 'cvv']);
    assert.equal(q('.nmi-card-entry button').disabled, false);
    return collect.callback;
  };
  return {window, q, click, login, enable, calls, requests, account, handlers};
}

test('member signs in, sees the grace schedule and checks access using only the signed-in session', async t => {
  const {window, q, calls, login, click} = page(t);
  assert.equal(calls.length, 0);
  await login();
  assert.match(q('#state').textContent, /Grace period/);
  assert.match(q('#schedule').textContent, /Next retry.*Dec.*4.*UTC/);
  assert.match(q('#guidance').textContent, /3 and 7 days/);
  assert.match(q('#history').textContent, /Declined/);
  assert.equal(q('#history button, #resend, #retry, #recover'), null);
  assert.equal(q('#password').value, '');
  await click('#paid');
  assert.match(q('#message').textContent, /access confirmed/);
  await click('#sign-out');
  assert.equal(q('#details').childElementCount, 0);
  assert.equal(q('#workspace').hidden, true);
  assert.deepEqual(calls.map(c => c.action), ['login', 'status', 'paid', 'logout']);
  for (const {action, path, request} of calls) {
    assert.equal(path, '/api/recovery/' + action);
    assert.equal(request.method, 'POST');
    assert.equal(request.cache, 'no-store');
    assert.equal(request.redirect, 'error');
    assert.equal(request.credentials, 'omit');
    assert.equal(request.referrerPolicy, 'same-origin');
    assert.equal(request.headers.Authorization, action === 'login' ? undefined : 'Bearer fixture-session');
  }
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  assert.doesNotMatch(q('body').innerHTML, /fixture-session|fixture-password|1122/);
});

test('saving a card on a current account requires consent and never pays', async t => {
  const {q, login, click, enable, handlers, account, requests} = page(t, 'member', active);
  handlers.replace = () => {
    account.card = {last4: '4422', expiry: '2033-02', version: 3};
    return {ok: true};
  };
  await login();
  await click('#replace');
  assert.equal(q('#consent').checked, false);
  assert.deepEqual(requests('fields'), []);
  const cancelled = await enable();
  await click('.nmi-card-entry button');
  await click('#consent');
  await cancelled({token: 'cancelled'});
  assert.equal(q('.nmi-card-entry'), null);
  assert.deepEqual(requests('replace'), []);
  const callback = await enable();
  await click('.nmi-card-entry button');
  await callback({token: 'one-use', ignored: 'private'});
  await callback({token: 'replay'});
  assert.deepEqual(requests('replace'), [{token: 'one-use', consent: true, version: 2}]);
  assert.equal(q('#card').textContent, '•••• 4422');
  assert.equal(q('#expiry').textContent, 'Expires 02 / 2033');
  assert.equal(q('#recover'), null);
  assert.deepEqual(requests('recover'), []);
  assert.doesNotMatch(q('body').innerHTML, /one-use|private|fixture-session/);
});

test('replacement preserves a restriction until a distinct confirmed balance payment', async t => {
  const {window, q, login, click, enable, handlers, account, requests} = page(t, 'member',
    {state: 'past_due', paid_access: false, next_retry_at: null});
  handlers.replace = () => {
    account.card = {last4: '4444', expiry: '2031-02', version: 3};
    account.can_recover = true;
    return {ok: true};
  };
  handlers.recover = () => {
    account.history = [{...failed, status: 'success', kind: 'recover', receipt_id, last4: '4444'}, failed];
    Object.assign(account, active);
    return {ok: true};
  };
  await login();
  assert.equal(q('#recover'), null);
  await click('#replace');
  const callback = await enable();
  await click('.nmi-card-entry button');
  await callback({token: 'synthetic'});
  await click('#paid');
  assert.equal(q('#access').textContent, 'Restricted');
  assert.deepEqual(requests('recover'), []);
  await click('#recover');
  assert.match(q('#dialog').textContent, /CA\$99\.00.*4444/);
  await click('#cancel');
  assert.deepEqual(requests('recover'), []);
  await click('#recover');
  const confirm = q('#confirm');
  confirm.click();
  confirm.click();
  await tick();
  assert.deepEqual(requests('recover'), [{prior_decline, invoice_id, confirm: true}]);
  await click('#paid');
  assert.equal(q('#access').textContent, 'Available');
  assert.equal(q('#recover'), null);
  assert.equal(window.document.querySelectorAll('#history button').length, 1);
  await click('#history button');
  assert.match(q('dialog.receipt').textContent, /CA\$99\.00.*4444/);
  assert.ok(q('#dialog').textContent.includes(receipt_id));
  let printed = false;
  window.print = () => { printed = true; };
  await click('#print');
  assert.ok(printed);
});

test('assigned staff can resend once without charging, then retry the same decline explicitly', async t => {
  const {q, login, click, handlers, account, requests} = page(t, 'staff');
  handlers.resend = () => {
    account.notices = [{kind: 'resend', at: due_at, status: 'queued'}];
    account.can_resend = false;
    return {ok: true};
  };
  handlers.retry = () => { account.can_retry = false; return {ok: true}; };
  await login();
  assert.equal(q('#replace, #recover, #paid'), null);
  await click('#resend');
  await click('#confirm');
  assert.deepEqual(requests('resend'), [{prior_decline}]);
  assert.deepEqual(requests('retry'), []);
  assert.match(q('#details').textContent, /Notification history.*Sign-in link.*Queued/);
  assert.equal(q('#resend'), null);
  await click('#retry');
  await click('#confirm');
  assert.deepEqual(requests('retry'), [{prior_decline, invoice_id, confirm: true}]);
  assert.equal(q('#retry'), null);
  assert.match(q('#message').textContent, /not confirmed/);
});

test('unknown result has no retry, charge or receipt and raw metadata cannot become DOM', async t => {
  const {q, login} = page(t, 'staff', {state: 'review', history: [
    {...failed, status: 'unknown', receipt_id, last4: 'unmasked', kind: '<script>', raw: 'fixture-sensitive'}]});
  await login();
  assert.match(q('#history').textContent, /Under review/);
  assert.equal(q('#retry, #recover, #resend, #history button'), null);
  assert.doesNotMatch(q('#details').innerHTML, /unmasked|<script>|fixture-sensitive|Declined/);
});

test('role mismatch, expired sessions and late status responses cannot expose a retired dashboard', async t => {
  const {q, login, click, handlers, account, calls} = page(t, 'staff', {role: 'member'});
  await login();
  assert.equal(q('#details').childElementCount, 0);
  assert.equal(calls.at(-1).action, 'logout');
  account.role = 'staff';
  await login();
  handlers.status = () => ({error: 401});
  await click('#refresh');
  assert.equal(q('#details').childElementCount, 0);
  let resolve;
  handlers.status = () => new Promise(done => { resolve = done; });
  await login();
  await click('#sign-out');
  resolve(account);
  await tick();
  assert.equal(q('#workspace').hidden, true);
  assert.equal(q('#details').childElementCount, 0);
});

test('live fields are refused and a lost payment response requires a fresh read', async t => {
  const {q, login, click, handlers, requests} = page(t, 'member', {can_recover: true});
  handlers.fields = () => ({gateway: 'nmi', mode: 'live', tokenizationKey: 'forbidden'});
  handlers.recover = () => { throw new Error('provider-detail'); };
  await login();
  await click('#replace');
  await click('#consent');
  assert.equal(q('script[data-tokenization-key], .nmi-card-entry'), null);
  assert.equal(q('#consent').checked, false);
  await click('#cancel');
  await click('#recover');
  await click('#confirm');
  assert.equal(q('#recover'), null);
  assert.match(q('#message').textContent, /Result unconfirmed/);
  assert.doesNotMatch(q('body').innerHTML, /provider-detail|forbidden/);
  await click('#refresh');
  assert.ok(q('#recover'));
  assert.equal(requests('recover').length, 1);
});

test('an initial method starts at version zero and accelerated TEST dates are explicit', async t => {
  const {q, login, click, handlers, account, enable, requests} = page(t, 'member',
    {...active, card: null, history: [], accelerated: true});
  handlers.replace = () => {
    account.card = {last4: '9090', expiry: '2030-07', version: 1};
    return {ok: true};
  };
  await login();
  assert.match(q('#identity').textContent, /Accelerated TEST.*1 minute per day/);
  assert.match(q('#history').textContent, /No records/);
  assert.equal(q('#replace').textContent, 'Add card');
  await click('#replace');
  const callback = await enable();
  await click('.nmi-card-entry button');
  await callback({token: 'synthetic'});
  assert.deepEqual(requests('replace'), [{version: 0, consent: true, token: 'synthetic'}]);
  assert.equal(q('#replace').textContent, 'Replace card');
  assert.equal(q('#card').textContent, '•••• 9090');
});

test('wrong currency or price cannot enable payment or a card update', async t => {
  const {q, login, click, account} = page(t, 'member', {currency: 'USD', can_recover: true});
  await login();
  assert.equal(q('#replace, #recover'), null);
  account.currency = 'CAD';
  account.amount_cents = 1;
  await click('#refresh');
  assert.equal(q('#replace, #recover'), null);
  assert.match(q('#message').textContent, /unavailable/);
});

test('an old receipt cannot confirm a new payment, and a review pauses all mutations', async t => {
  const {q, login, click, handlers, account} = page(t, 'member', {can_recover: true});
  handlers.recover = () => {
    Object.assign(account, active, {history: [{...failed, invoice_id: prior_decline, status: 'success', receipt_id}]});
    return {ok: true};
  };
  await login();
  await click('#recover');
  await click('#confirm');
  assert.match(q('#message').textContent, /not confirmed/);
  account.state = 'review';
  await click('#refresh');
  assert.equal(q('#replace, #recover, #retry, #resend'), null);
  assert.ok(q('#paid'));
});

test('access is checked again for the resource and denial leaves billing available',async t=>{
  const {q,login,click,account}=page(t);
  await login();
  await click('#paid');
  assert.match(q('#member-resource').textContent,/members-only/);
  account.paid_access=false;
  await click('#paid');
  assert.equal(q('#member-resource').textContent,'');
  assert.ok(q('#replace'));
  assert.ok(q('#history'));
});
test('member and staff search only the displayed payment history, with receipts attached to paid rows',async t=>{
  for(const role of ['member','staff']){
    const {q,login,window,calls}=page(t,role,{history:[failed,{...failed,receipt_id,status:'success',last4:'6543'}]});
    await login();
    const filter=term=>{
      q('#filter').value=term;
      q('#filter').dispatchEvent(new window.Event('input'));
    };
    filter('declined');
    assert.equal(q('#history button'),null);
    filter('6543');
    assert.ok(q('#history button'));
    filter('nothing here');
    assert.match(q('#history').textContent,/No matching/);
    filter(invoice_id);
    assert.equal(q('#history tbody').rows.length,2);
    assert.deepEqual(calls.map(c=>c.action),['login','status']);
  }
});
