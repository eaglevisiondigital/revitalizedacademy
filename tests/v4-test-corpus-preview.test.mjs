import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { createHandler } from '../netlify/founder-test-preview-functions/founder-review.mjs';
import { expectedModel } from '../scripts/backend/v4-test-corpus-binding.mjs';

const origin = 'https://deploy-preview-42--revitalizedacademy.netlify.app';
const context = { deploy: { context: 'deploy-preview' } };
const excerpt = 'Synthetic policy: a sample coaching plan begins when a sample lead enrolls.';
const baseEnv = {
  RVA_V4_TEST_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test_only_key_abcd',
  RVA_V4_TEST_CORPUS_PROBE_ACTOR: 'test-actor',
  RVA_V4_TEST_CORPUS_EXCERPT: excerpt,
  RVA_V4_OPENAI_MODEL: expectedModel,
  OPENAI_API_KEY: 'test-injected-secret',
};

function fixture({ env = baseEnv, actor = 'test-actor', validAnswer = true, providerResponse } = {}) {
  const calls = [];
  const handler = createHandler({
    env,
    expectedRuleDigest: createHash('sha256').update(excerpt).digest('hex'),
    sessionVerifier: async token => token === 'synthetic.token.receipt' ? actor : null,
    requestFetch: async (url, request) => {
      calls.push({ url, request });
      if (providerResponse) return providerResponse;
      return Response.json({ id: 'resp_fixture', status: 'completed', model: expectedModel, output: [{
        type: 'message', role: 'assistant', content: [{ type: 'output_text', text: JSON.stringify({
          show_in_free_lead_roadmap: !validAnswer, visibility_begins: 'client',
        }) }],
      }] });
    },
  });
  return { calls, handler };
}

function post(action = 'corpus-proof', { token = 'synthetic.token.receipt', requestOrigin = origin, url = origin } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: requestOrigin };
  if (token) headers.Authorization = 'Bearer ' + token;
  return new Request(url + '/founder-review/v4', { method: 'POST', headers, body: JSON.stringify({ action }) });
}

test('preview, same-origin and specific TEST identity are required', async () => {
  const { calls, handler } = fixture({ actor: 'unrelated-actor' });
  assert.equal((await handler(post(), { deploy: { context: 'production' } })).status, 404);
  assert.equal((await handler(post('corpus-proof', { url: 'https://revitalizedacademy.com' }), context)).status, 404);
  assert.equal((await handler(post('corpus-proof', { requestOrigin: 'https://other.example' }), context)).status, 403);
  assert.equal((await handler(post('corpus-proof', { token: '' }), context)).status, 401);
  assert.equal((await handler(post(), context)).status, 403);
  assert.equal(calls.length, 0);
});

test('generation and release stay held with a valid TEST session', async () => {
  const { calls, handler } = fixture();
  for (const action of ['generate','release']) {
    const response = await handler(post(action), context);
    assert.equal(response.status, 423);
    assert.equal((await response.json()).code, 'ROADMAP_HELD');
  }
  assert.equal(calls.length, 0);
});

test('mismatched corpus and provider answer fail closed', async () => {
  const a = fixture({ env: { ...baseEnv, RVA_V4_TEST_CORPUS_EXCERPT: excerpt + 'changed' } });
  assert.equal((await a.handler(post(), context)).status, 503);
  assert.equal(a.calls.length, 0);
  const b = fixture({ validAnswer: false });
  assert.equal((await b.handler(post(), context)).status, 502);
  assert.equal(b.calls.length, 1);
});

test('uses a fixed endpoint and verified evidence, with no report or credential in the response', async () => {
  const { calls, handler } = fixture();
  const response = await handler(post(), context);
  assert.equal(response.status, 200);
  const receipt = await response.json();
  assert.equal(receipt.code, 'CORPUS_PROOF_PASSED');
  assert.equal(receipt.corpus.records, 310);
  assert.equal(receipt.roadmap, 'held');
  assert.equal(calls[0].url, 'https://api.openai.com/v1/responses');
  const request = JSON.parse(calls[0].request.body);
  assert.equal(request.store, false);
  assert.equal(request.model, expectedModel);
  assert.ok(request.input[1].content.includes(excerpt));
  assert.ok(!JSON.stringify(receipt).includes(baseEnv.OPENAI_API_KEY));
  assert.ok(!JSON.stringify(receipt).includes(excerpt));
});

test('preview sign-in never renders a privileged Supabase key', async () => {
  const { handler } = fixture({ env: { ...baseEnv, RVA_V4_TEST_SUPABASE_PUBLISHABLE_KEY: 'sb_secret_rejected' } });
  const response = await handler(new Request(origin + '/founder-review/v4'), context);
  assert.equal(response.status, 503);
  assert.ok(!(await response.text()).includes('sb_secret'));
});

test('provider failures report only the status and an approved error code', async () => {
  for (const code of ['insufficient_quota', 'unexpected_private_value']) {
    const { handler } = fixture({ providerResponse: Response.json({ error: {
      code, message: 'Provider details must stay private.',
    } }, { status: 429 }) });
    const response = await handler(post(), context);
    assert.equal(response.status, 502);
    const expected = { code: 'OPENAI_REQUEST_FAILED', upstreamStatus: 429 };
    if (code === 'insufficient_quota') expected.upstreamCode = code;
    assert.deepEqual(await response.json(), expected);
  }
});
