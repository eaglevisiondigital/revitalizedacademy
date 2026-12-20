import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { setImmediate as settle } from 'node:timers/promises';
import { JSDOM } from 'jsdom';
import office from '../netlify/functions/affiliate-friday-office.mjs';
import { createLiveAffiliateOperations } from '../portal/affiliate-office/live-operations.mjs';
import { connectLiveAffiliateOffice } from '../portal/affiliate-office/live-office.mjs';

// Compose the recovered deployed client with the candidate function. These tests
// use only synthetic in-memory RPC responses; they do not establish the hosted
// RPC's response shape or authenticate any person.
const origin = 'https://revitalizedacademy.com';
const actor = '11111111-1111-4111-8111-111111111111';
const other = '22222222-2222-4222-8222-222222222222';
const session = { user: { id: actor }, access_token: 'synthetic-current-token' };
const limited = {
  access: 'limited',
  profile: { referral_code: 'RVA-0123456789' },
  capabilities: ['contacts', 'tasks', 'personal_links'],
};
const envelope = (data, subject = actor) => ({
  schema_version: 1,
  subject_user_id: subject,
  request_id: 'synthetic-request-0001',
  data,
});

function fixture(t, upstream, getSession = async () => session) {
  const original = globalThis.Netlify;
  const values = {
    RVA_AFFILIATE_OFFICE_ENABLED: 'true',
    RVA_AFFILIATE_OFFICE_SUPABASE_URL: 'https://synthetic-office.supabase.invalid',
    RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: 'synthetic-public-key',
  };
  globalThis.Netlify = { env: { get: name => values[name] } };
  t.after(() => { globalThis.Netlify = original; });
  const seen = [], lost = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://synthetic-office.supabase.invalid');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-current-token');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: actor, email_confirmed_at: '2026-11-30' });
    if (url.pathname === '/rest/v1/rpc/get_my_staff_access') return Response.json([]);
    assert.equal(url.pathname, '/rest/v1/rpc/affiliate_friday_operation');
    const payload = JSON.parse(options.body);
    seen.push(payload);
    return upstream(payload);
  });
  const api = createLiveAffiliateOperations({
    getSession,
    fetchImpl: async (url, options) => {
      assert.equal(new URL(url).origin, origin);
      return office(new Request(url, options), { deploy: { context: 'production' } });
    },
    onAccessLost: reason => lost.push(reason),
    makeKey: () => 'synthetic-idempotency-0001',
  });
  t.after(() => api.dispose());
  return { api, seen, lost };
}

test('the handler wraps the bare database session shape for the live client', async t => {
  const { api, seen } = fixture(t, () => Response.json(limited));
  assert.equal(await api.verifyAccess(), 'RVA-0123456789');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].p_action, 'session');
});

test('the live client accepts an RPC envelope bound to the verified caller', async t => {
  const { api, seen } = fixture(t, () => Response.json(envelope(limited)));
  assert.equal(await api.verifyAccess(), 'RVA-0123456789');
  assert.deepEqual(seen, [{ p_action: 'session', p_input: {}, p_idempotency_key: null }]);
});

test('the handler rejects an upstream envelope bound to a different account', async t => {
  const { api } = fixture(t, () => Response.json(envelope(limited, other)));
  await assert.rejects(api.verifyAccess(), error => error.code === 'request_failed' && error.status === 503);
});

test('an upstream authorization denial remains a 403 access loss', async t => {
  const { api, lost } = fixture(t, () => Response.json({ code: '42501' }, { status: 403 }));
  await assert.rejects(api.verifyAccess(), error => error.code === 'access_denied' && error.status === 403);
  assert.deepEqual(lost, ['access_denied']);
});

test('HTTP 200 does not bypass the required capabilities', async t => {
  const { api, lost } = fixture(t, () => Response.json(envelope({ ...limited, capabilities: ['contacts'] })));
  await assert.rejects(api.verifyAccess(), error => error.code === 'access_denied');
  assert.deepEqual(lost, ['access_denied']);
});

test('contact and task reads preserve pagination and require valid envelopes', async t => {
  const { api, seen } = fixture(t, payload => Response.json(envelope(
    payload.p_action === 'session' ? limited : { items: [], next_cursor: null }
  )));
  await api.verifyAccess();
  assert.deepEqual(await api.listContacts(), { items: [], next: null });
  assert.deepEqual(await api.listTasks(), { items: [], next: null });
  assert.deepEqual(seen.slice(1), [
    { p_action: 'contacts.list', p_input: { limit: 50 }, p_idempotency_key: null },
    { p_action: 'tasks.list', p_input: { limit: 50 }, p_idempotency_key: null },
  ]);
});

test('rechecking access and refreshing My contacts preserve drafts and the pages already opened', async t => {
  const { window: win } = new JSDOM('<main id="office"></main>', {
    url: origin + '/portal/?workspace=affiliate#referrals', pretendToBeVisual: true,
  });
  const doc = win.document, host = doc.querySelector('#office');
  const button = name => host.querySelector(`[data-affiliate-action="${name}"]`);
  const calls = [];
  let label = 'Original', cursor = 'c1', hold, denied = false;
  const connection = connectLiveAffiliateOffice({
    doc, win, host, getSession: async () => session,
    fetchImpl: async url => {
      const endpoint = new URL(url);
      if (endpoint.pathname.endsWith('/session')) {
        calls.push('session');
        return denied ? new Response(null, {status: 403}) : Response.json(envelope(limited));
      }
      const next = endpoint.searchParams.get('cursor');
      calls.push(next || 'first');
      const result = Response.json(envelope({
        items: [{id: next ? 'second' : 'first', first_name: next ? label : 'First'}],
        next_cursor: next ? null : cursor,
      }));
      if (hold) await hold;
      return result;
    },
  });
  t.after(() => { connection.dispose(); win.close(); });
  await connection.ready;
  await settle();
  const input = host.querySelector('[data-affiliate-form="create-contact"] input');
  input.value = 'Unsaved';
  button('more-contacts').click();
  await settle();
  assert.match(host.textContent, /Original/);
  label = 'Assigned';
  cursor = 'c2';
  doc.dispatchEvent(new win.Event('visibilitychange'));
  await settle();
  assert.deepEqual(calls, ['session', 'first', 'c1', 'session', 'first', 'c2']);
  assert.match(host.textContent, /Assigned/);
  assert.equal(button('more-contacts'), null);

  const search = host.querySelector('[data-office-list="contacts"] input[type="search"]');
  const results = host.querySelector('[data-office-results="contacts"]');
  search.value = 'latest';
  search.dispatchEvent(new win.Event('input', { bubbles: true }));
  assert.match(results.textContent, /No contacts to display/);

  let release;
  hold = new Promise(resolve => { release = resolve; });
  const older = connection.revalidate();
  await settle();
  hold = null;
  label = 'Latest';
  button('refresh-contacts').click();
  await settle();
  release();
  await older;
  assert.equal(search.isConnected, true);
  assert.equal(search.value, 'latest');
  assert.match(results.textContent, /Latest/);
  assert.doesNotMatch(results.textContent, /First|Assigned/);
  assert.equal(input.isConnected, true);
  assert.equal(input.value, 'Unsaved');
  denied = true;
  await connection.revalidate();
  assert.equal(calls.at(-1), 'session');
  assert.equal(host.textContent, '');
});

async function contactOffice(t, page = 'referrals') {
  const { window: win } = new JSDOM('<main id="office"></main>', {
    url: origin + '/portal/?workspace=affiliate#' + page, pretendToBeVisual: true,
  });
  const doc = win.document, host = doc.querySelector('#office');
  const find = selector => host.querySelector(selector);
  const lead = { id: 'lead', first_name: 'Former', email: 'former@example.invalid', phone: '5550001' };
  const kept = { id: 'kept', first_name: 'Other' };
  const data = { contacts: [lead, kept], next: null, denied: false, hold: null };
  const connection = connectLiveAffiliateOffice({
    doc, win, host, getSession: async () => session,
    fetchImpl: async url => {
      const route = new URL(url).pathname.replace('/api/affiliate-office/', '');
      const ok = value => Response.json(envelope(value));
      if (route === 'session') return ok(limited);
      if (route === 'contacts') {
        if (data.hold) await data.hold;
        return ok({items: data.contacts, next_cursor: data.next});
      }
      if (route === 'tasks') return ok({items: [{id: 'task', title: 'Call Former', contact_id: lead.id}], next_cursor: null});
      if (data.denied) return new Response(null, {status: 404});
      if (route === 'contacts/lead') {
        if (data.openHold) await data.openHold;
        return ok(lead);
      }
      if (route === 'contacts/lead/notes') return ok({
        items: [{id: 'note', contact_id: lead.id, body: 'Private note'}], next_cursor: null,
      });
      throw new Error('Unexpected route');
    },
  });
  t.after(() => { connection.dispose(); win.close(); });
  await connection.ready;
  await settle();
  const open = () => find('[data-contact-list] [data-value="lead"]').click();
  return { win, host, find, data, kept, connection, open };
}

test('refresh clears revoked details, notes, linked tasks and links without erasing an unrelated task draft', async t => {
  const { host, find, data, kept, connection, open } = await contactOffice(t, 'dashboard');
  open();
  await settle();
  assert.match(host.textContent, /Private note/);
  assert.ok(find('a[href^="mailto:"]'));
  const task = find('[data-affiliate-form="create-task"]');
  task.elements.title.value = 'Keep this';
  task.elements.contact_id.value = kept.id;
  data.contacts = [kept];
  await connection.revalidate();
  assert.doesNotMatch(host.innerHTML, /Former|former@example|5550001|Private note/);
  assert.equal(find('[data-affiliate-form="update-contact"]'), null);
  assert.equal(find('[data-affiliate-form="create-note"]'), null);
  assert.equal(task.isConnected, true);
  assert.equal(task.elements.title.value, 'Keep this');
  assert.equal(task.elements.contact_id.value, kept.id);
});

test('a contact displaced by pagination keeps its draft only while an authorized read succeeds', async t => {
  const { host, find, data, kept, connection, open } = await contactOffice(t);
  open();
  await settle();
  const draft = find('[data-affiliate-form="create-note"] textarea');
  draft.value = 'Unsaved note';
  data.contacts = [kept];
  data.next = 'more';
  await connection.revalidate();
  assert.equal(draft.isConnected, true);
  assert.equal(draft.value, 'Unsaved note');
  data.denied = true;
  await connection.revalidate();
  assert.equal(draft.isConnected, false);
  assert.doesNotMatch(host.innerHTML, /Former|Private note/);
});

test('a denied note save removes the stale contact and blocks an earlier list from restoring it', async t => {
  const { win, host, find, data, connection, open } = await contactOffice(t);
  open();
  await settle();
  const unrelated = find('[data-affiliate-form="create-contact"] input');
  unrelated.value = 'Keep this';
  let resume;
  data.hold = new Promise(resolve => { resume = resolve; });
  const pending = connection.revalidate();
  await settle();
  data.denied = true;
  const note = find('[data-affiliate-form="create-note"]');
  note.elements.body.value = 'Draft';
  note.dispatchEvent(new win.Event('submit', { bubbles: true, cancelable: true }));
  await settle();
  resume();
  await pending;
  assert.doesNotMatch(host.innerHTML, /Former|Private note/);
  assert.match(host.textContent, /Other/);
  assert.equal(unrelated.isConnected, true);
  assert.equal(unrelated.value, 'Keep this');
});

test('a denied contact read clears its stale row and leaves unrelated form fields intact', async t => {
  const { host, find, data, open } = await contactOffice(t);
  const draft = find('[data-affiliate-form="create-contact"] input');
  draft.value = 'Keep this';
  data.denied = true;
  open();
  await settle();
  assert.doesNotMatch(host.innerHTML, /Former|Private note/);
  assert.match(host.textContent, /no longer available/);
  assert.equal(draft.isConnected, true);
  assert.equal(draft.value, 'Keep this');
});

test('changing a search during refresh cannot leave a removed contact visible', async t => {
  const { win, host, find, data, kept, connection } = await contactOffice(t);
  const field = find('[data-office-list="contacts"] input');
  const search = term => {
    field.value = term;
    field.dispatchEvent(new win.Event('input', { bubbles: true }));
  };
  search('nothing');
  let resume;
  data.hold = new Promise(resolve => { resume = resolve; });
  const pending = connection.revalidate();
  await settle();
  search('former');
  assert.match(host.textContent, /Former/);
  data.contacts = [kept];
  resume();
  await pending;
  assert.doesNotMatch(host.textContent, /Former/);
  assert.match(host.textContent, /No contacts to display/);
});

test('an older contact read cannot reopen a lead removed by a newer ownership check', async t => {
  const { host, data, kept, connection, open } = await contactOffice(t);
  let resume, finish;
  data.hold = new Promise(resolve => { resume = resolve; });
  data.openHold = new Promise(resolve => { finish = resolve; });
  const pending = connection.revalidate();
  await settle();
  open();
  await settle();
  data.contacts = [kept];
  resume();
  await pending;
  finish();
  await settle();
  assert.doesNotMatch(host.innerHTML, /Former|Private note/);
  assert.match(host.textContent, /Other/);
});

test('an eligible owner explicitly signs the Office NDA before the scoped workspace opens', async t => {
  const { window } = new JSDOM('<section id="office"></section>', {
    url: origin + '/portal/?workspace=affiliate', pretendToBeVisual: true, runScripts: 'outside-only',
  });
  const host = window.document.getElementById('office');
  window.eval(readFileSync(new URL('../portal/portal-dashboard-switcher.js', import.meta.url), 'utf8'));
  const dashboardControls = window.document.createElement('div');
  window.RVA_DASHBOARD_SWITCHER.mount(dashboardControls, { current: 'advocate', staffRole: 'owner', healthHope: true });
  const original = globalThis.Netlify;
  globalThis.Netlify = { env: { get: name => ({
    RVA_AFFILIATE_OFFICE_ENABLED: 'true',
    RVA_AFFILIATE_OFFICE_SUPABASE_URL: 'https://synthetic-office.supabase.invalid',
    RVA_AFFILIATE_OFFICE_SUPABASE_PUBLIC_KEY: 'synthetic-public-key',
  })[name] } };
  t.after(() => { globalThis.Netlify = original; window.close(); });
  const routes = [], lost = [], setupCalls = [];
  const termsHash = 'a'.repeat(64);
  const contact = { id: 'fictional-contact', first_name: 'Fictional Contact' };
  let granted = true, full = false, staffRole = 'owner';
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(url.origin, 'https://synthetic-office.supabase.invalid');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-current-token');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: actor, email_confirmed_at: '2026-11-30' });
    if (url.pathname === '/rest/v1/rpc/get_my_staff_access') {
      return Response.json([{ role: staffRole, status: 'active', onboarding_status: 'complete' }]);
    }
    if (url.pathname === '/rest/v1/my_staff_permissions_view') {
      assert.equal(url.searchParams.get('permission_key'), 'eq.referrals.manage');
      return Response.json([{ allowed: granted }]);
    }
    assert.equal(url.pathname, '/rest/v1/rpc/affiliate_friday_operation');
    const { p_action } = JSON.parse(options.body);
    if (!full) return Response.json({ code: '42501' }, { status: 403 });
    if (p_action === 'session') return Response.json(limited);
    if (p_action === 'contacts.list') return Response.json({
      items: [contact], next_cursor: null,
    });
    if (p_action === 'contacts.read') return Response.json(contact);
    return Response.json({ items: [], next_cursor: null });
  });

  const mount = () => connectLiveAffiliateOffice({
    doc: window.document, win: window, host, dashboardControls, getSession: async () => session,
    onAccessLost: reason => lost.push(reason),
    ownerOfficeSetup: async (action, signature) => {
      setupCalls.push([action, signature]);
      if (action === 'view') {
        return { name: 'Fictional NDA', version: '1', content_text: 'Review <these> terms.', content_hash: termsHash };
      }
      assert.deepEqual(signature, { p_signer_name: 'Fixture Owner', p_expected_hash: termsHash, p_accepted_terms: true });
      full = true;
      return { ok: true };
    },
    fetchImpl: async (url, options) => {
      const { pathname } = new URL(url);
      routes.push(pathname);
      const [, contactId] = pathname.match(/\/contacts\/([^/]+)/) || [];
      return office(new Request(url, options), { params: { contactId } });
    },
  });
  const connection = mount();
  t.after(() => connection.dispose());
  await connection.ready;
  assert.match(host.textContent, /Activate Advocate Office access/);
  assert.equal(host.querySelector('.office-setup-header details'), dashboardControls.firstElementChild);
  assert.equal(host.querySelectorAll('form').length, 0);
  assert.deepEqual(routes, ['/api/affiliate-office/session']);

  host.querySelector('[data-affiliate-action="review-setup"]').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(host.querySelector('.affiliate-agreement-text').textContent, 'Review <these> terms.');
  assert.deepEqual(setupCalls, [['view', undefined]]);
  assert.deepEqual(routes, ['/api/affiliate-office/session'], 'review cannot expose Office records');
  const setupForm = host.querySelector('[data-affiliate-form="sign-setup"]');
  setupForm.elements.signer_name.value = ' Fixture Owner ';
  setupForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  assert.equal(setupCalls.length, 1, 'the signer must actively accept the agreement');
  setupForm.elements.accepted_terms.checked = true;
  setupForm.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
  for (let index = 0; index < 10 && !host.textContent.includes('Fictional Contact'); index++) {
    await new Promise(resolve => setImmediate(resolve));
  }
  assert.equal(setupCalls.length, 2);
  assert.ok(routes.includes('/api/affiliate-office/tasks'));
  assert.match(host.textContent, /Fictional Contact/);
  assert.equal(host.querySelector('.office-heading strong').textContent, 'Advocate Office');
  assert.equal(host.querySelector('h1').textContent, 'Your Advocate Dashboard');
  assert.equal(host.querySelector('.nav-caption').textContent, 'ADVOCATE OPERATIONS');
  const switcher = host.querySelector('.office-topbar .dashboard-switcher');
  assert.equal(switcher.querySelector('summary').textContent, 'Advocate');
  assert.deepEqual([...switcher.querySelectorAll('nav a')].map(link => [
    link.textContent, link.getAttribute('href'), link.getAttribute('aria-current'),
  ]), [
    ['Owner', '/portal/', null],
    ['Health & Hope Live', '/portal/health-hope-live', null],
    ['Advocate', '/portal/?workspace=affiliate', 'page'],
    ['Member', '/member/app/', null],
  ]);

  host.querySelector('[data-affiliate-action="open-contact"]').click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(host.textContent, /Advocate notes/);
  assert.match(host.textContent, /Advocate follow-up note/);
  assert.doesNotMatch(host.textContent, /\baffiliate\b/i);

  host.querySelector('.office-nav [data-page="reports"]').click();
  assert.equal(host.querySelector('.office-topbar .dashboard-switcher'), switcher);
  assert.match(host.textContent, /Advocate reporting is unavailable/);
  assert.doesNotMatch(host.textContent, /\baffiliate\b/i);

  full = false;
  await connection.revalidate();
  assert.equal(host.textContent, '');
  assert.deepEqual(lost, ['access_denied']);

  granted = false;
  await assert.rejects(mount().ready, error => error.status === 403);
  granted = true;
  staffRole = 'coach';
  await assert.rejects(mount().ready, error => error.status === 403);
});

for (const change of ['sign-out', 'account-switch']) {
  test(`a ${change} while the session response is pending rejects the prior account's data`, async t => {
    let currentSession = session, releaseResponse, requestStarted;
    const started = new Promise(resolve => { requestStarted = resolve; });
    const response = new Promise(resolve => { releaseResponse = resolve; });
    const { api, lost, seen } = fixture(t, () => {
      requestStarted();
      return response;
    }, async () => currentSession);

    const pending = api.verifyAccess();
    await started;
    currentSession = change === 'sign-out'
      ? null
      : { user: { id: other }, access_token: 'synthetic-replacement-token' };
    releaseResponse(Response.json(envelope(limited)));

    const expected = change === 'sign-out' ? 'sign_in_required' : 'account_changed';
    await assert.rejects(pending, error => error.code === expected);
    assert.deepEqual(lost, [expected]);
    assert.equal(seen.length, 1, 'the failed operation must not retry under a different identity');
  });
}
