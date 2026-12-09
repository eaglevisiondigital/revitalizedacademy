import assert from 'node:assert/strict';
import { advisorGenerationHandler, generateAdvisorDraft, type AdvisorDependencies } from '../../supabase/functions/wave2-advisor/generation.ts';

const origin = 'https://preview.example.invalid';
const id = 'af82c8c3-ff4a-483c-9b39-dd0f82e652b5';
const context = { question: 'How am I doing?', category: 'general', mode: 'answer_if_supported', status: 'queued', scores: [{ score: 67 }] };
const source = { chunk_id: id, source_title: 'An approved program source', content: 'Approved material', similarity: 0.91 };
const request = () => new Request(origin, {
  method: 'POST',
  headers: { origin, 'Content-Type': 'application/json' },
  body: JSON.stringify({ request_id: id }),
});

function dependencies(overrides: Partial<AdvisorDependencies> = {}) {
  const calls: unknown[] = [];
  const deps: AdvisorDependencies = {
    userId: async () => 'member',
    context: async () => context,
    claim: async (id, user) => { calls.push(['claim', id, user]); return true; },
    sources: async question => { calls.push(['retrieve', question]); return [source]; },
    generate: async (data, sources) => { calls.push(['generate', data, sources]); return 'Draft for coach'; },
    finish: async (id, user, draft, sources) => { calls.push(['finish', id, user, draft, sources]); },
    ...overrides,
  };
  return { deps, calls };
}

Deno.test('a missing key leaves a saved question eligible and never calls retrieval or provider', async () => {
  const { deps, calls } = dependencies();
  const handler = advisorGenerationHandler({ origins: [origin], providerReady: false, dependencies: deps });
  const response = await handler(request());
  assert.equal(response.status, 503);
  assert.equal((await response.json()).status, 'generation_unavailable');
  assert.deepEqual(calls, []);
});

Deno.test('human-only and unauthorized questions never claim a generation attempt', async () => {
  const routed = dependencies({ context: async () => ({ ...context, mode: 'block_and_escalate', status: 'coach_review' }) });
  const denied = dependencies({ context: async () => null });
  for (const [input, status] of [[routed, 200], [denied, 404]] as const) {
    const handler = advisorGenerationHandler({ origins: [origin], providerReady: true, dependencies: input.deps });
    assert.equal((await handler(request())).status, status);
    assert.deepEqual(input.calls, []);
  }
});

Deno.test('approved sources and current context produce a draft for review with no answer in response', async () => {
  const { deps, calls } = dependencies();
  const handler = advisorGenerationHandler({ origins: [origin], providerReady: true, dependencies: deps });
  assert.deepEqual(await (await handler(request())).json(), { status: 'coach_review' });
  assert.deepEqual(calls, [
    ['claim', id, 'member'], ['retrieve', context.question], ['generate', context, [source]],
    ['finish', id, 'member', 'Draft for coach', [source]],
  ]);
});

Deno.test('an unsupported question or uncertain provider attempt enters human review without retry', async () => {
  const empty = dependencies({ sources: async () => [] });
  const failure = dependencies({ generate: async () => { throw new Error('transport failure'); } });
  for (const input of [empty, failure]) {
    const handler = advisorGenerationHandler({ origins: [origin], providerReady: true, dependencies: input.deps });
    assert.deepEqual(await (await handler(request())).json(), { status: 'coach_review' });
    assert.equal(input.calls.filter(call => (call as unknown[])[0] === 'claim').length, 1);
    assert.deepEqual(input.calls.at(-1), ['finish', id, 'member', null, input === empty ? [] : [source]]);
  }
});

Deno.test('the OpenAI binding sends bounded approved material with storage disabled', async () => {
  let sent: Record<string, unknown> = {};
  const transport = async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(input, 'https://api.openai.com/v1/responses');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer fake-test-key');
    sent = JSON.parse(String(init?.body));
    return Response.json({ output: [{ type: 'message', content: [{ type: 'output_text', text: 'Synthetic draft' }] }] });
  };
  assert.equal(await generateAdvisorDraft('fake-test-key', context, [source], transport), 'Synthetic draft');
  assert.equal(sent.store, false);
  assert.deepEqual(JSON.parse(String(sent.input)).live_member_context, { scores: context.scores });
  assert.match(String(sent.input), /Approved material/);
});
