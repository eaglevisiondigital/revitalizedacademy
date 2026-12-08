import assert from 'node:assert/strict';
import {test} from 'node:test';
import agreementDelivery, {config} from '../netlify/backoffice-enrollment-preview-functions/client-lifecycle-delivery.mts';
import {createAgreementDelivery} from '../netlify/backoffice-enrollment-preview-functions/_shared/agreement-delivery.mjs';
import {previewPaymentEnvironment} from '../netlify/lib/preview-payment-environment.mts';
import scope from '../config/backoffice-enrollment-preview.json' with {type: 'json'};

const origin = `https://deploy-preview-${scope.review}--${scope.host}`;
const supabase = `https://${scope.projectRef}.supabase.co`;
const authUrl = supabase + '/auth/v1/user';
const resendUrl = 'https://api.resend.com/emails';
const claimUrl = supabase + '/rest/v1/rpc/claim_production_agreement_delivery';
const finishUrl = supabase + '/rest/v1/rpc/finish_production_agreement_delivery';
const statusUrl = supabase + '/rest/v1/rpc/backoffice_agreement_delivery_status';
const agreementId = '4278da03-2304-4c62-adfd-c3d24e4217d9';
const actorId = '1132904e-938d-45ab-b917-caf874efbed4';
const jobId = '0bb4f95d-4aa8-44d7-83d2-54fe03122cc0';
const messageId = 'de5fea0d-77d1-46d6-b987-beb4fa90ed91';
const recipient = 'test@example.invalid';
const fragment = '#enroll=' + 'a1'.repeat(32);

const runtime = {
  RVA_PAYMENTS_MODE: 'sandbox', RVA_PAYMENTS_ENABLED: 'true', RVA_PAYMENT_GATEWAY: 'nmi',
  RVA_PAYMENTS_PREVIEW_ORIGINS: origin, RVA_PAYMENTS_SUPABASE_URL: supabase,
  RVA_PAYMENTS_SUPABASE_ANON_KEY: 'preview-public-fixture', RVA_PAYMENTS_SUPABASE_SERVICE_ROLE_KEY: 'preview-service-fixture',
  RVA_PAYMENTS_PROOF_RECIPIENTS: recipient, RVA_BACKOFFICE_RESEND_API_KEY: 'preview-resend-fixture',
  RVA_BACKOFFICE_EMAIL_FROM: 'ReVitalized Test <preview@example.invalid>',
};
const context = {site: {id: scope.siteId}, deploy: {context: 'deploy-preview', id: 'ab'.repeat(12), published: false}};

function request({body = {client_agreement_id: agreementId}, headers = {}} = {}) {
  return new Request(origin + config.path, {
    method: 'POST', headers: {Origin: origin, Authorization: 'Bearer verified-staff-fixture', ...headers},
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

function fixture({bindings = {}, job = {}, responses = {}} = {}) {
  const calls = [];
  const env = previewPaymentEnvironment(scope, request(), context, {get: key => ({...runtime, ...bindings})[key]});
  const handler = createAgreementDelivery(env, async (url, options) => {
    calls.push({url, headers: options.headers, body: options.body && JSON.parse(options.body)});
    const reply = responses[url];
    if (reply) return reply();
    if (url === authUrl) return Response.json({id: actorId, email_confirmed_at: '2026-12-01'});
    if (url === claimUrl) return Response.json({
      id: jobId, recipient, subject: 'Your ReVitalized Academy agreement is ready',
      body: 'Review your agreement at https://revitalizedacademy.com/member/onboarding/' + fragment, ...job,
    });
    if (url === resendUrl) return Response.json({id: messageId});
    if (url === finishUrl || url === statusUrl) return Response.json(null);
    assert.fail('Unexpected network call: ' + url);
  });
  return {handler, calls};
}

test('PR #301 registers a private same-origin agreement route and rejects a published deployment', async () => {
  assert.equal(config.path, '/api/backoffice/agreements/deliver');
  globalThis.Netlify = {env: {get: key => runtime[key]}};
  try {
    const result = await agreementDelivery(request(), {...context, deploy: {...context.deploy, published: true}});
    assert.equal(result.status, 503);
    assert.deepEqual(await result.json(), {error: 'agreement_delivery_unavailable'});
  } finally {
    delete globalThis.Netlify;
  }
});

test('agreement dispatch preserves the claim fragment on the preview and records actual provider acceptance', async () => {
  const {handler, calls} = fixture();
  const response = await handler(request());
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const {accepted_at, ...details} = await response.json();
  assert.ok(Number.isFinite(Date.parse(accepted_at)));
  assert.deepEqual(details, {ok: true, provider_accepted: true, agreement_id: agreementId, job_id: jobId,
    provider: 'resend', provider_message_id: messageId});
  assert.deepEqual(calls.map(call => call.url), [authUrl, claimUrl, resendUrl, finishUrl]);
  assert.equal(calls[0].headers.Authorization, 'Bearer verified-staff-fixture');
  assert.deepEqual(calls[1].body, {p_actor: actorId, p_agreement_id: agreementId});
  assert.equal(calls[2].headers['Idempotency-Key'], `rva-preview-${scope.review}-agreement-${jobId}`);
  assert.deepEqual(calls[2].body.to, [recipient]);
  const link = origin + '/member/onboarding/' + fragment;
  assert.ok(calls[2].body.text.includes(link));
  assert.ok(calls[2].body.html.includes('href="' + link + '"'));
  assert.ok(!JSON.stringify(calls[2].body).includes('https://revitalizedacademy.com/'));
  assert.ok(!JSON.stringify(details).includes(fragment));
  assert.deepEqual(calls[3].body, {p_actor: actorId, p_job_id: jobId, p_message_id: messageId});
});

test('agreement dispatch rejects malformed input, cross-origin calls and unverified staff', async () => {
  const {handler, calls} = fixture({responses: {[authUrl]: () => Response.json({id: actorId})}});
  assert.equal((await handler(request({headers: {Origin: 'https://other.example.invalid'}}))).status, 403);
  assert.equal((await handler(request({headers: {Authorization: 'invalid'}}))).status, 401);
  assert.equal((await handler(request({body: 'malformed'}))).status, 400);
  assert.equal((await handler(request({body: {client_agreement_id: agreementId, recipient}}))).status, 400);
  assert.equal((await handler(request())).status, 403);
  assert.deepEqual(calls.map(call => call.url), [authUrl]);
});

test('agreement dispatch requires dedicated preview mail bindings before claiming a queued job', async () => {
  const {handler, calls} = fixture({bindings: {RVA_BACKOFFICE_RESEND_API_KEY: undefined, RESEND_API_KEY: 'other-mail-key'}});
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {error: 'agreement_email_unavailable'});
  assert.deepEqual(calls.map(call => call.url), [authUrl]);
});

test('agreement dispatch refuses foreign, malformed or ambiguous URLs and non-allowlisted recipients', async () => {
  const cases = [
    [{recipient: 'foreign@example.invalid'}, 'sandbox_recipient_not_allowed', 403],
    [{body: 'Go to https://other.example.invalid/member/onboarding/' + fragment}, 'agreement_invitation_unavailable', 409],
    [{body: 'Go to ' + origin + '/member/onboarding/?extra=value' + fragment}, 'agreement_invitation_unavailable', 409],
    [{body: 'Go to ' + origin + '/member/onboarding/ then https://other.example.invalid/'}, 'agreement_invitation_unavailable', 409],
  ];
  for (const [job, error, status] of cases) {
    const {handler, calls} = fixture({job});
    const response = await handler(request());
    assert.equal(response.status, status);
    assert.deepEqual(await response.json(), {error});
    assert.deepEqual(calls.map(call => call.url), [authUrl, claimUrl, finishUrl]);
    assert.equal(calls[2].body.p_message_id, null);
  }
});

test('agreement dispatch reads previous provider acceptance and cannot replace an in-progress job', async () => {
  const sentAt = '2026-12-08T04:00:00.000Z';
  const responses = status => ({[claimUrl]: () => Response.json(null), [statusUrl]: () => Response.json({
    id: jobId, status, provider_message_id: messageId, sent_at: sentAt,
  })});
  const prior = fixture({responses: responses('sent')});
  const result = await prior.handler(request());
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), {ok: true, provider_accepted: true, previously_accepted: true,
    agreement_id: agreementId, job_id: jobId, provider: 'resend', provider_message_id: messageId, accepted_at: sentAt});
  assert.deepEqual(prior.calls.map(call => call.url), [authUrl, claimUrl, statusUrl]);

  const busy = fixture({responses: responses('processing')});
  const response = await busy.handler(request());
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {error: 'agreement_delivery_in_progress'});
  assert.deepEqual(busy.calls.map(call => call.url), [authUrl, claimUrl, statusUrl]);
});

test('agreement dispatch reports a missing outbox job and reuses its job key on ambiguous provider acknowledgement', async () => {
  const noJob = fixture({responses: {[claimUrl]: () => Response.json(null)}});
  const missing = await noJob.handler(request());
  assert.equal(missing.status, 409);
  assert.deepEqual(await missing.json(), {error: 'agreement_delivery_job_unavailable'});
  assert.deepEqual(noJob.calls.map(call => call.url), [authUrl, claimUrl, statusUrl]);

  let replied = false;
  const noReceipt = fixture({responses: {[resendUrl]: () => {
    if (replied) return Response.json({id: messageId});
    replied = true;
    return Response.json({});
  }}});
  const failed = await noReceipt.handler(request());
  assert.equal(failed.status, 503);
  assert.deepEqual(await failed.json(), {error: 'agreement_delivery_pending'});
  assert.deepEqual(noReceipt.calls.map(call => call.url), [authUrl, claimUrl, resendUrl]);
  assert.equal((await noReceipt.handler(request())).status, 200);
  assert.equal(noReceipt.calls[2].headers['Idempotency-Key'], noReceipt.calls[5].headers['Idempotency-Key']);
  assert.deepEqual(noReceipt.calls[2].body, noReceipt.calls[5].body);
});

test('agreement dispatch keeps accepted mail leased if persistence fails', async () => {
  const noReadback = fixture({responses: {[finishUrl]: () => Response.json({}, {status: 500})}});
  const uncertain = await noReadback.handler(request());
  assert.equal(uncertain.status, 503);
  assert.deepEqual(await uncertain.json(), {error: 'agreement_delivery_record_unavailable'});
  assert.deepEqual(noReadback.calls.map(call => call.url), [authUrl, claimUrl, resendUrl, finishUrl]);
  assert.equal(noReadback.calls.at(-1).body.p_message_id, messageId);
});
