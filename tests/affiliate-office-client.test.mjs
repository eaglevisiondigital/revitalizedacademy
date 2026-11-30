import assert from 'node:assert/strict';
import test from 'node:test';
import office from '../netlify/functions/affiliate-friday-office.mjs';
import { createLiveAffiliateOperations } from '../portal/affiliate-office/live-operations.mjs';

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
    assert.equal(url.href, 'https://synthetic-office.supabase.invalid/rest/v1/rpc/affiliate_friday_operation');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-current-token');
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

test('recovered live client rejects the bare session shape used by the handler unit mocks', async t => {
  const { api, seen } = fixture(t, () => Response.json(limited));
  await assert.rejects(api.verifyAccess(), error => error.code === 'invalid_response');
  assert.equal(seen.length, 1);
  assert.equal(seen[0].p_action, 'session');
});

test('recovered live client accepts a correctly bound RPC envelope through the unchanged handler', async t => {
  const { api, seen } = fixture(t, () => Response.json(envelope(limited)));
  assert.equal(await api.verifyAccess(), 'RVA-0123456789');
  assert.deepEqual(seen, [{ p_action: 'session', p_input: {}, p_idempotency_key: null }]);
});

test('the client rejects an envelope bound to a different account', async t => {
  const { api } = fixture(t, () => Response.json(envelope(limited, other)));
  await assert.rejects(api.verifyAccess(), error => error.code === 'invalid_response');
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
