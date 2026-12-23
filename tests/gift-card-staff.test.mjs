import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {setImmediate as settle} from 'node:timers/promises';
import {JSDOM} from 'jsdom';
import {handleGiftStaff} from '../netlify/functions/_shared/gift-card-staff.mjs';
import {giftCodeHash} from '../netlify/functions/_shared/gift-common.mjs';

const origin = 'https://deploy-preview-123--revitalizedacademy.netlify.app';
const url = 'https://ferlxtisjxdvkjkgkqiy.supabase.co';
const actor = '11111111-aaaa-4bbb-8ccc-111111111111';
const id = '22222222-aaaa-4bbb-8ccc-222222222222';
const request_id = '33333333-aaaa-4bbb-8ccc-333333333333';
const recipient = 'test@example.invalid';
const manual = {
  amount_cents: 26700, currency: 'CAD', recipient_email: recipient, recipient_name: 'Test recipient',
  recipient_message: 'Enjoy!', reason: 'Winter giveaway', request_id,
};
const card = {
  id, code_last4: 'AB23', source: 'manual', initial_amount_cents: 26700, balance_cents: 26700,
  status: 'active', created_at: '2026-12-18T15:30:00Z', created_by: actor, currency: 'CAD',
  updated_at: '2026-12-18T15:30:00.123456+00:00',
  recipient_email: recipient, recipient_name: '<img src=x>', recipient_message: manual.recipient_message,
};
const resend = {id, expected_updated_at: card.updated_at};
const entry = {
  entry_type: 'issue_manual', amount_cents: 26700, balance_after_cents: 26700, created_at: card.created_at,
  actor, note: manual.reason,
};

function api() {
  const config = {
    CONTEXT: 'deploy-preview', RVA_PAYMENT_GATEWAY: 'nmi', RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true',
    SITE_ID: 'ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06', DEPLOY_PRIME_URL: origin, RVA_PAYMENTS_PREVIEW_ORIGIN: origin,
    RVA_PAYMENTS_ORIGIN: origin, RVA_PAYMENTS_SUPABASE_URL: url, RVA_PAYMENTS_SUPABASE_ANON_KEY: 'public-fixture',
    RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'service-fixture', RVA_PAYMENTS_SANDBOX_RECIPIENTS: recipient,
    RESEND_API_KEY: 'mail-fixture', REVITALIZED_EMAIL_FROM: 'staff@example.invalid',
  };
  const state = {
    config, mail: [], calls: [], staff: true, user: {id: actor, email_confirmed_at: card.created_at},
    authorization: 'Bearer signed-session', accepted: true,
  };
  async function fetcher(target, options) {
    if (target === url + '/auth/v1/user') {
      assert.equal(options.headers.apikey, 'public-fixture');
      assert.equal(options.headers.Authorization, state.authorization);
      return Response.json(state.user);
    }
    const body = JSON.parse(options.body);
    if (target === 'https://api.resend.com/emails') {
      state.mail.push(body);
      return state.accepted ? Response.json({id: 'test-message'}) : Response.json({}, {status: 503});
    }
    assert.equal(target, url + '/rest/v1/rpc/gift_card_command');
    assert.equal(options.headers.Authorization, 'Bearer service-fixture');
    assert.equal(body.p_data.actor_id, actor);
    state.calls.push(body);
    if (!state.staff) return Response.json({message: 'gift_card_forbidden'}, {status: 403});
    const record = {...card, code_last4: body.p_data.code_last4 || card.code_last4,
      code_hash: 'private-hash', processor_id: 'private-identifier'};
    switch (body.p_action) {
      case 'authorize': return Response.json({authorized: true});
      case 'list': return Response.json({cards: [record], total: 1});
      case 'detail': return Response.json({card: record, ledger: [{...entry, secret: 'private-note'}]});
      case 'void': return Response.json({card: {...record, status: 'voided', balance_cents: 0}});
      case 'issue': return Response.json({card: record});
      case 'resend':
        if (state.rotated) return Response.json({message: 'gift_card_changed'}, {status: 409});
        return Response.json({card: record});
      default: assert.fail('Unexpected RPC');
    }
  }
  state.call = (action, body = {}) => handleGiftStaff(action, body, {
    env: {get: key => config[key]}, fetcher,
    request: new Request(origin + '/api/gift-cards/staff-' + action,
      {headers: state.authorization ? {Authorization: state.authorization} : {}}),
  });
  return state;
}

test('staff endpoint requires TEST, verified email, server-derived identity and current staff authorization', async () => {
  const app = api();
  app.config.CONTEXT = 'production';
  await assert.rejects(app.call('list'), {code: 'payments_unavailable'});
  app.config.CONTEXT = 'deploy-preview';
  app.authorization = '';
  await assert.rejects(app.call('list'), {status: 401});
  app.authorization = 'Bearer signed-session';
  app.user.email_confirmed_at = null;
  await assert.rejects(app.call('detail', {id}), {status: 403});
  app.user.email_confirmed_at = card.created_at;
  for (const body of [{actor_id: actor}, {role: 'owner'}, {status: 'disabled'}, {offset: -1}]) {
    await assert.rejects(app.call('list', body), {code: 'invalid_request'});
  }
  await assert.rejects(app.call('issue', {...manual, code_hash: 'injected'}), {code: 'invalid_request'});
  await assert.rejects(app.call('resend', {id, recipient_email: 'other@example.invalid'}), {code: 'invalid_request'});
  assert.equal(app.calls.length, 0);
  app.staff = false;
  for (const [action, body] of Object.entries({list: {}, detail: {id}, issue: manual, resend, void: {id, reason: 'Test'}})) {
    await assert.rejects(app.call(action, body), {code: 'gift_card_forbidden', status: 403});
  }
  assert.equal(app.mail.length, 0);
});

test('manual issue, resend, ledger, search and void protect the code and all provider fields', async () => {
  const app = api();
  for (const [action, body] of [['issue', manual], ['resend', resend]]) {
    const result = await app.call(action, body);
    assert.equal(result.delivered, true);
    const message = app.mail.at(-1);
    assert.deepEqual(message.to, [recipient]);
    assert.equal(message.text, '');
    assert.match(message.html, /revitalized-logo-dark-approved-v69\.png/);
    assert.match(message.html, /&lt;img src=x&gt;/);
    assert.ok(!message.html.includes(card.recipient_name));
    const code = message.html.match(/RVA-(?:[A-Z2-9]{4}-){3}[A-Z2-9]{4}/)[0];
    const {p_action, p_data} = app.calls.at(-1);
    assert.equal(p_action, action);
    if (action === 'resend') assert.equal(p_data.expected_updated_at, card.updated_at);
    assert.equal(p_data.code_hash, giftCodeHash(code));
    assert.equal(result.card.code_last4, code.slice(-4));
    assert.ok(!JSON.stringify({result, calls: app.calls}).includes(code));
    assert.ok(!JSON.stringify(result).includes('private-'));
    assert.ok(!message.html.includes(manual.reason));
  }
  assert.notEqual(app.mail[0].html, app.mail[1].html);
  const list = await app.call('list', {search: ' AB23 ', status: 'active'});
  assert.deepEqual(app.calls.at(-1).p_data, {actor_id: actor, search: 'AB23', status: 'active', offset: 0});
  const detail = await app.call('detail', {id});
  assert.equal(detail.ledger[0].note, manual.reason);
  const result = await app.call('void', {id, reason: ' Duplicate '});
  assert.equal(result.card.status, 'voided');
  assert.equal(app.calls.at(-1).p_data.reason, 'Duplicate');
  assert.doesNotMatch(JSON.stringify({list, detail, result}), /private-|code_hash|processor/);
  assert.equal(app.mail.length, 2);
});

test('a missing, stale or concurrently changed resend version cannot send another email', async () => {
  const app = api();
  const conflict = {code: 'gift_card_changed', status: 409};
  for (const expected_updated_at of [undefined, null, '2026-12-18T15:30:00.123455+00:00']) {
    await assert.rejects(app.call('resend', {id, expected_updated_at}), conflict);
  }
  assert.ok(app.calls.every(call => call.p_action === 'detail'));
  app.rotated = true; // The version still matched at preflight, but has changed under the SQL lock.
  await assert.rejects(app.call('resend', resend), conflict);
  assert.equal(app.calls.at(-1).p_action, 'resend');
  assert.equal(app.mail.length, 0);
});

test('reasons, delivery configuration and allowlist are checked before any write', async () => {
  const app = api();
  for (const reason of ['', '   ', 'x'.repeat(501)]) {
    await assert.rejects(app.call('issue', {...manual, reason}), {code: 'gift_card_reason_required'});
    await assert.rejects(app.call('void', {id, reason}), {code: 'gift_card_reason_required'});
  }
  await assert.rejects(app.call('issue', {...manual, amount_cents: 999}), {code: 'invalid_amount'});
  app.config.RVA_PAYMENTS_SANDBOX_RECIPIENTS = '*';
  await assert.rejects(app.call('issue', manual), {code: 'sandbox_recipient_not_allowed'});
  await assert.rejects(app.call('resend', resend), {code: 'sandbox_recipient_not_allowed'});
  app.config.RVA_PAYMENTS_SANDBOX_RECIPIENTS = recipient;
  app.config.RESEND_API_KEY = '';
  await assert.rejects(app.call('resend', resend), {code: 'gift_email_unavailable'});
  assert.ok(app.calls.every(call => ['authorize', 'detail'].includes(call.p_action)));
  assert.equal(app.mail.length, 0);
  app.config.RESEND_API_KEY = 'mail-fixture';
  app.accepted = false;
  assert.equal((await app.call('issue', manual)).delivered, false);
});

function portalFixture(t, host = origin) {
  const read = file => readFileSync(new URL('../portal/' + file, import.meta.url), 'utf8');
  const {window} = new JSDOM(read('index.html'), {url: host + '/portal/#billing', runScripts: 'outside-only'});
  t.after(() => window.close());
  const doc = window.document;
  const state = {role: 'owner', epoch: 0, finance: true, calls: [], el: id => doc.getElementById('gift-' + id)};
  const session = () => ({userId: actor, epoch: state.epoch});
  window.RVA_ENV = {environment: 'staging', giftCheckoutPreview: true};
  window.RA_PORTAL = {
    authClient: {auth: {getSession: async () => ({data: {session: {user: {id: actor}, access_token: 'fixture'}}})}},
    captureStaffSession: session, currentStaffRole: () => state.role, hasPermission: () => state.finance,
    createAuthenticatedTaskGuard() {
      let generation = 0;
      return {
        begin: () => ({generation: ++generation, session: session()}),
        current: task => task.generation === generation && task.session.epoch === state.epoch,
        cancel: () => { generation++; },
      };
    },
    formatDate: value => value,
  };
  window.confirm = () => true;
  window.scrollTo = () => {};
  window.fetch = async (path, options) => {
    assert.equal(options.headers.Authorization, 'Bearer fixture');
    assert.equal(options.cache, 'no-store');
    const action = path.replace('/api/gift-cards/staff-', '');
    state.calls.push([action, JSON.parse(options.body)]);
    if (state.delay) await state.delay;
    if (state.stale && action === 'resend') return Response.json({error: 'gift_card_changed'}, {status: 409});
    return Response.json({cards: [card], total: 1, card, ledger: [entry], delivered: true});
  };
  window.eval(read('portal-shell.js'));
  window.eval(read('portal-gift-cards.js'));
  state.emit = name => doc.dispatchEvent(new window.CustomEvent('ra:' + name));
  return state;
}

test('Billing staff can search, see a literal-text ledger, resend, void with reason and issue a manual card', async t => {
  const app = portalFixture(t);
  const {el} = app;
  await settle();
  assert.equal(el('cards-panel').hidden, false);
  assert.ok(el('results').textContent.includes(card.recipient_name));
  assert.equal(el('results').querySelector('img'), null);
  el('search').elements.search.value = 'AB23';
  el('search').elements.status.value = 'active';
  el('search').requestSubmit();
  await settle();
  assert.deepEqual(app.calls.at(-1), ['list', {search: 'AB23', status: 'active', offset: 0}]);
  el('results').querySelector('button').click();
  await settle();
  assert.match(el('ledger').textContent, /Winter giveaway/);
  assert.equal(el('summary').querySelector('img'), null);
  el('resend').click();
  await settle();
  assert.deepEqual(app.calls.at(-1), ['resend', resend]);
  el('results').querySelector('button').click();
  await settle();
  el('void').elements.reason.value = '    ';
  el('void').requestSubmit();
  assert.match(el('status').textContent, /reason/);
  el('void').elements.reason.value = 'Duplicate';
  el('void').requestSubmit();
  await settle();
  assert.deepEqual(app.calls.at(-1), ['void', {id, reason: 'Duplicate'}]);
  el('new').click();
  const form = el('issue');
  for (const [name, value] of Object.entries({
    amount: '267.00', currency: 'CAD', recipient_name: manual.recipient_name, recipient_email: recipient,
    recipient_message: manual.recipient_message, reason: manual.reason,
  })) form.elements[name].value = value;
  form.requestSubmit();
  form.requestSubmit();
  await settle();
  assert.equal(app.calls.filter(([name]) => name === 'issue').length, 1);
  const sent = app.calls.at(-1)[1];
  assert.match(sent.request_id, /^[a-f0-9-]{36}$/);
  assert.deepEqual(sent, {...manual, request_id: sent.request_id});
  assert.match(el('status').textContent, /Email accepted/);
});

test('a stale resend hides old controls and requires ledger refresh without automatic retry', async t => {
  const app = portalFixture(t);
  const {el} = app;
  await settle();
  el('results').querySelector('button').click();
  await settle();
  app.stale = true;
  el('resend').click();
  await settle();
  assert.match(el('status').textContent, /Refresh/);
  assert.equal(el('controls').hidden, true);
  el('status').querySelector('button').click();
  await settle();
  assert.deepEqual(app.calls.map(([action]) => action), ['list', 'detail', 'resend', 'detail']);
  assert.equal(el('controls').hidden, false);
});

test('privilege loss or sign-out clears UI and invalidates delayed responses, production stays inert', async t => {
  const app = portalFixture(t);
  const {el} = app;
  await settle();
  app.role = 'member';
  app.emit('permissions-loaded');
  assert.equal(el('cards-panel').hidden, true);
  assert.equal(el('results').textContent, '');
  app.role = 'owner';
  app.finance = false;
  app.emit('permissions-loaded');
  assert.equal(app.calls.length, 1);
  const {promise, resolve} = Promise.withResolvers();
  app.finance = true;
  app.delay = promise;
  app.emit('permissions-loaded');
  await settle();
  app.epoch++;
  app.emit('staff-access-reset');
  resolve();
  await settle();
  assert.equal(el('results').textContent, '');
  assert.equal(el('cards-panel').hidden, true);
  const prod = portalFixture(t, 'https://revitalizedacademy.com');
  await settle();
  assert.equal(prod.el('cards-panel').hidden, true);
  assert.equal(prod.calls.length, 0);
});
