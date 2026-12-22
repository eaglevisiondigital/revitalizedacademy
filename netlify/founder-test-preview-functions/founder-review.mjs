import { createHash, randomBytes } from 'node:crypto';
import { isTestPublishableKey, verifyTestSession } from '../../scripts/backend/v4-test-session.cjs';
import { corpus, expectedModel, planRuleDigest } from '../../scripts/backend/v4-test-corpus-binding.mjs';

const issuer = 'https://ferlxtisjxdvkjkgkqiy.supabase.co/auth/v1';
const api = 'https://api.openai.com/v1/responses';
const route = '/founder-review/v4';
const safeHeaders = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'Referrer-Policy': 'no-referrer',
};

function json(code, status, extra = {}) {
  return Response.json({ code, ...extra }, { status, headers: safeHeaders });
}

function page(key) {
  const nonce = randomBytes(18).toString('base64');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Founder TEST</title>
<main><h1>Founder TEST</h1><p>Verify the December 22 source set with a test account. Roadmap generation is held.</p>
<form id="proof"><p><label>TEST email <input name="email" type="email" autocomplete="off" required></label></p>
<p><label>TEST password <input name="password" type="password" autocomplete="off" required></label></p>
<button type="submit">Run corpus check</button></form><pre id="result" aria-live="polite"></pre></main>
<script nonce="${nonce}">
const form = document.querySelector('#proof');
const result = document.querySelector('#result');
form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = form.querySelector('button');
  button.disabled = true;
  result.textContent = 'Checking TEST sign-in…';
  const {email,password} = Object.fromEntries(new FormData(form));
  form.reset();
  try {
    const auth = await fetch(${JSON.stringify(issuer + '/token?grant_type=password')}, {
      method: 'POST', cache: 'no-store', redirect: 'error',
      headers: {apikey: ${JSON.stringify(key)}, 'Content-Type': 'application/json'},
      body: JSON.stringify({email,password}),
    });
    if (!auth.ok) { result.textContent = 'TEST sign-in failed (HTTP ' + auth.status + ').'; return; }
    const {access_token} = await auth.json();
    const proof = await fetch(${JSON.stringify(route)}, {
      method: 'POST', cache: 'no-store', redirect: 'error',
      headers: {Authorization: 'Bearer ' + access_token, 'Content-Type': 'application/json'},
      body: JSON.stringify({action: 'corpus-proof'}),
    });
    result.textContent = JSON.stringify({httpStatus:proof.status, ...await proof.json()}, null, 2);
  } catch { result.textContent = 'TEST request failed.'; }
  finally { button.disabled = false; }
});
</script></html>`, {
    headers: {
      ...safeHeaders,
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; connect-src 'self' ${new URL(issuer).origin}; base-uri 'none'; frame-ancestors 'none'; form-action 'none'`,
    },
  });
}

const schema = {
  type: 'object',
  properties: { show_in_free_lead_roadmap: { type: 'boolean' }, visibility_begins: { type: 'string', enum: ['lead','client'] } },
  required: ['show_in_free_lead_roadmap','visibility_begins'],
  additionalProperties: false,
};

const reportableProviderCodes = new Set([
  'api_key_spend_limit_exceeded',
  'credit_balance_exhausted',
  'insufficient_quota',
  'invalid_api_key',
  'model_not_found',
  'organization_spend_limit_exceeded',
  'organization_usage_limit_exceeded',
  'project_spend_limit_exceeded',
  'rate_limit_exceeded',
  'slow_down',
]);

async function providerFailure(response) {
  const body = await response.json().catch(() => null);
  const code = body?.error?.code;
  const details = { upstreamStatus: response.status };
  if (reportableProviderCodes.has(code)) details.upstreamCode = code;
  return json('OPENAI_REQUEST_FAILED', 502, details);
}

async function runCorpusProof(env, requestFetch, expectedRuleDigest) {
  const source = env.RVA_V4_TEST_CORPUS_EXCERPT;
  if (!env.OPENAI_API_KEY || env.RVA_V4_OPENAI_MODEL !== expectedModel) return json('OPENAI_CONFIGURATION_REQUIRED', 503);
  if (!source || createHash('sha256').update(source).digest('hex') !== expectedRuleDigest) return json('CORPUS_BINDING_MISMATCH', 503);
  try {
    const response = await requestFetch(api, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(18000),
      headers: { Authorization: 'Bearer ' + env.OPENAI_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: expectedModel, store: false, max_output_tokens: 250, reasoning: { effort: 'none' },
        input: [{ role: 'developer', content: 'Use only the supplied policy excerpt. Do not infer any personal facts.' },
          { role: 'user', content: 'Policy excerpt:\n' + source + '\nIs the 40-day plan visible in the free lead Roadmap, and when does it become visible?' }],
        text: { format: { type: 'json_schema', name: 'founder_corpus_proof', strict: true, schema } },
      }),
    });
    if (!response.ok) return providerFailure(response);
    const result = await response.json();
    const texts = result.output?.filter(item => item.type === 'message' && item.role === 'assistant')
      .flatMap(item => item.content?.filter(value => value.type === 'output_text') ?? []);
    if (result.status !== 'completed' || result.model !== expectedModel || texts?.length !== 1 || !/^resp_[\w-]+$/.test(result.id)) {
      return json('OPENAI_PROOF_UNVERIFIED', 502);
    }
    const answer = JSON.parse(texts[0].text);
    if (Object.keys(answer).length !== 2 || answer.show_in_free_lead_roadmap !== false || answer.visibility_begins !== 'client') {
      return json('OPENAI_PROOF_UNVERIFIED', 502);
    }
    return json('CORPUS_PROOF_PASSED', 200, {
      auth: 'supabase-test', corpus, verifiedPolicy: answer,
      model: result.model, responseIdDigest: createHash('sha256').update(result.id).digest('hex'), roadmap: 'held',
    });
  } catch {
    return json('OPENAI_PROOF_UNVERIFIED', 502);
  }
}

export function createHandler({ env = process.env, sessionVerifier = verifyTestSession, requestFetch = fetch, expectedRuleDigest = planRuleDigest } = {}) {
  return async (request, context) => {
    const url = new URL(request.url);
    if (context?.deploy?.context !== 'deploy-preview' ||
        !/^deploy-preview-[1-9][0-9]*--revitalizedacademy\.netlify\.app$/.test(url.hostname) ||
        url.protocol !== 'https:' || url.pathname !== route) return json('NOT_FOUND', 404);
    const key = env.RVA_V4_TEST_SUPABASE_PUBLISHABLE_KEY;
    if (!isTestPublishableKey(key)) return json('TEST_AUTH_CONFIGURATION_REQUIRED', 503);
    if (request.method === 'GET') return page(key);
    if (request.method !== 'POST') return json('METHOD_NOT_ALLOWED', 405);
    if (request.headers.get('Origin') !== url.origin) return json('ORIGIN_DENIED', 403);
    const token = request.headers.get('Authorization')?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];
    if (!token) return json('TEST_AUTH_REQUIRED', 401);
    const actor = await sessionVerifier(token, key);
    if (!actor || !env.RVA_V4_TEST_CORPUS_PROBE_ACTOR || actor !== env.RVA_V4_TEST_CORPUS_PROBE_ACTOR) {
      return json('TEST_PROBE_ACTOR_DENIED', 403);
    }
    let body;
    try {
      const raw = await request.text();
      if (Buffer.byteLength(raw) > 512 || !request.headers.get('Content-Type')?.startsWith('application/json')) return json('INVALID_REQUEST', 400);
      body = JSON.parse(raw);
    } catch { return json('INVALID_REQUEST', 400); }
    if (!body || Array.isArray(body) || Object.keys(body).length !== 1) return json('INVALID_REQUEST', 400);
    if (body.action === 'generate' || body.action === 'release') return json('ROADMAP_HELD', 423);
    if (body.action !== 'corpus-proof') return json('INVALID_REQUEST', 400);
    return runCorpusProof(env, requestFetch, expectedRuleDigest);
  };
}

export const config = { path: '/founder-review/v4', method: ['GET','POST'] };
export default createHandler();
