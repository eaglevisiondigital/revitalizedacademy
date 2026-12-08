import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createStaffPasswordReset} from '../netlify/backoffice-enrollment-preview-functions/_shared/staff-password-reset.mjs';
import {backofficePreviewEnvironment} from '../netlify/backoffice-enrollment-preview-functions/_shared/environment.mts';
import reset, {config} from '../netlify/backoffice-enrollment-preview-functions/staff-password-reset.mts';
import scope from '../config/backoffice-enrollment-preview.json' with {type: 'json'};

const alias = `https://deploy-preview-${scope.review}--${scope.host}`;
const immutable = `https://${'ab'.repeat(12)}--${scope.host}`;
const database = `https://${scope.projectRef}.supabase.co`;
const allowlistEmail = 'staff@example.invalid';
const actorId = '29e2fc45-5bb5-4c81-b7eb-971924128aa0';
const providerId = '832d26f8-93a3-4399-9718-7d98c5a1fecc';
const token = 'abcd'.repeat(14);
const endpoints = {
  eligibility: database + '/rest/v1/rpc/backoffice_staff_recovery_eligible',
  link: database + '/auth/v1/admin/generate_link',
  resend: 'https://api.resend.com/emails',
};
const generatedLink = {
  id: actorId, email: allowlistEmail, verification_type: 'recovery', hashed_token: token,
  action_link: `${database}/auth/v1/verify?token=${token}&type=recovery&redirect_to=https%3A%2F%2Frevitalizedacademy.com`,
};
const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', published: false, id: 'ab'.repeat(12)}};
const runtime = {
  RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
  RVA_PAYMENTS_PREVIEW_ORIGINS: alias, RVA_PAYMENTS_SUPABASE_URL: database,
  RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'service-fixture',
  RVA_BACKOFFICE_STAFF_RECOVERY_RECIPIENTS: allowlistEmail,
  RVA_PAYMENTS_PROOF_RECIPIENTS: 'payment-proof@example.invalid',
  RVA_BACKOFFICE_TEST_RECIPIENTS: 'other-test@example.invalid',
  RVA_BACKOFFICE_RESEND_API_KEY: 'resend-fixture', RVA_BACKOFFICE_EMAIL_FROM: 'Test <sender@example.invalid>',
};

function request({origin = alias, headers = {}, body = {email: allowlistEmail}} = {}) {
  return new Request(origin + config.path, {
    method: 'POST', headers: {Origin: origin, 'Content-Type': 'application/json', ...headers},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function fixture({origin = alias, overrides = {}, responses = {}} = {}) {
  const calls = [];
  const env = backofficePreviewEnvironment(request({origin}), context, {get: key => ({...runtime, ...overrides})[key]});
  const handle = createStaffPasswordReset(env, async (url, options) => {
    calls.push({url, headers: options.headers, body: JSON.parse(options.body)});
    if (responses[url]) return responses[url]();
    if (url === endpoints.eligibility) return Response.json(actorId);
    if (url === endpoints.link) return Response.json(generatedLink);
    if (url === endpoints.resend) return Response.json({id: providerId});
    assert.fail(`Unexpected destination ${url}`);
  });
  return {calls, handle};
}

const generic = {ok: true, message: 'If that email belongs to a staff account, a password reset email will be sent.'};

test('password reset is registered only in the backoffice preview and published deployments fail closed', async () => {
  assert.equal(config.path, '/api/backoffice/staff-password-reset');
  globalThis.Netlify = {env: {get: key => runtime[key]}};
  try {
    const result = await reset(request(), {...context, deploy: {...context.deploy, published: true}});
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), {error: 'staff_recovery_unavailable'});
  } finally {
    delete globalThis.Netlify;
  }
});

test('isolated eligible staff reset sends the exact address an alias fragment link anonymously', async () => {
  const {calls, handle} = fixture({origin: immutable});
  const response = await handle(request({origin: immutable, body: {email: ' STAFF@example.invalid '}}));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
  assert.deepEqual(await response.json(), generic);
  assert.deepEqual(calls.map(call => call.url), Object.values(endpoints));
  assert.deepEqual(calls[0].body, {p_email: allowlistEmail});
  assert.deepEqual(calls[1].body, {type: 'recovery', email: allowlistEmail});
  assert.deepEqual(calls[2].body.to, [allowlistEmail]);
  assert.match(calls[2].headers['Idempotency-Key'], /^rva-backoffice-staff-recovery-[a-f0-9]{64}$/);
  assert.ok(calls[2].body.text.includes(alias + '/portal/password-reset.html#type=recovery&token_hash=' + token));
  assert.ok(!calls[2].body.text.includes('https://revitalizedacademy.com/'));
  assert.ok(!calls[2].body.text.includes(immutable));
});

test('cross-origin and malformed reset requests do not access Auth or Resend', async () => {
  const {calls, handle} = fixture();
  assert.equal((await handle(request({headers: {Origin: 'https://revitalizedacademy.com'}}))).status, 403);
  assert.equal((await handle(request({headers: {'Content-Type': 'text/plain'}}))).status, 400);
  assert.equal((await handle(request({body: '{malformed'}))).status, 400);
  assert.equal((await handle(request({body: {email: allowlistEmail, redirect_to: 'https://other.example.invalid'}}))).status, 400);
  assert.equal((await handle(request({body: 'a'.repeat(1025)}))).status, 413);
  assert.deepEqual(calls, []);
});

test('only the dedicated staff allowlist can access eligibility and missing configuration fails closed', async () => {
  const {calls, handle} = fixture();
  for (const email of ['payment-proof@example.invalid', 'other-test@example.invalid', 'someone@example.invalid']) {
    const response = await handle(request({body: {email}}));
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), generic);
  }
  assert.deepEqual(calls, []);

  for (const overrides of [
    {RVA_BACKOFFICE_STAFF_RECOVERY_RECIPIENTS: ''},
    {RVA_BACKOFFICE_STAFF_RECOVERY_RECIPIENTS: '*@example.invalid'},
    {RVA_BACKOFFICE_RESEND_API_KEY: '', RESEND_API_KEY: 'do-not-use'},
  ]) {
    const {calls, handle} = fixture({overrides});
    const response = await handle(request());
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {error: 'staff_recovery_unavailable'});
    assert.deepEqual(calls, []);
  }
});

test('rate suppression, nonstaff, and provider errors share the same reset response', async () => {
  const blocked = fixture({responses: {[endpoints.eligibility]: () => Response.json(null)}});
  const response = await blocked.handle(request());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), generic);
  assert.deepEqual(blocked.calls.map(call => call.url), [endpoints.eligibility]);

  const failed = fixture({responses: {[endpoints.resend]: () => Response.json({private: token}, {status: 500})}});
  const provider = await failed.handle(request());
  assert.equal(provider.status, 200);
  assert.deepEqual(await provider.json(), generic);
  assert.deepEqual(failed.calls.map(call => call.url), Object.values(endpoints));
});

test('reset credentials for another Auth user, email, project, or action are never mailed', async () => {
  for (const change of [
    {id: providerId}, {email: 'somebody@example.invalid'}, {verification_type: 'signup'},
    {action_link: generatedLink.action_link.replace(database, 'https://other.example.invalid')},
    {action_link: generatedLink.action_link.replace(token, 'another')},
  ]) {
    const {calls, handle} = fixture({responses: {[endpoints.link]: () => Response.json({...generatedLink, ...change})}});
    const response = await handle(request());
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), generic);
    assert.deepEqual(calls.map(call => call.url), [endpoints.eligibility, endpoints.link]);
  }
});
