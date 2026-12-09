import { createClient } from 'npm:@supabase/supabase-js@2.57.4';
import { callerClient } from '../_shared/authorization.ts';
import { edgeEnvironment } from '../_shared/environment.ts';
import { advisorGenerationHandler, generateAdvisorDraft } from './generation.ts';

Deno.serve(async (request) => {
  let environment: ReturnType<typeof edgeEnvironment>;
  try {
    environment = edgeEnvironment();
  } catch {
    return new Response(null, { status: 503 });
  }
  if (environment.environment !== 'staging' && environment.environment !== 'local') {
    return new Response(null, { status: 404 });
  }
  const serviceKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}').default ||
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const apiKey = Deno.env.get('OPENAI_API_KEY');
  const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1] || '';
  if (!serviceKey) return new Response(null, { status: 503 });
  const caller = callerClient(environment.supabaseUrl, serviceKey, bearer);
  const service = createClient(environment.supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  return advisorGenerationHandler({
    origins: environment.allowedOrigins,
    providerReady: environment.environment === 'staging' && Boolean(apiKey),
    dependencies: {
      async userId() {
        if (!bearer) return null;
        const { data, error } = await caller.auth.getUser(bearer);
        return error ? null : data.user?.id || null;
      },
      async context(id) {
        const { data, error } = await caller.rpc('get_my_wave2_advisor_context', { p_request_id: id });
        if (error && error.code !== '42501') throw new Error('Advisor context unavailable');
        return error ? null : data;
      },
      async claim(id, userId) {
        const { data, error } = await service.rpc('claim_wave2_advisor_generation', {
          p_request_id: id, p_user_id: userId,
        });
        if (error) throw new Error('Advisor request could not be claimed');
        return data === true;
      },
      async sources(question) {
        const { data: policy, error: policyError } = await service.from('coach_companion_policies')
          .select('minimum_retrieval_confidence').eq('policy_key', 'revitalized-default').eq('active', true).maybeSingle();
        if (policyError || !policy) return [];
        const threshold = Number(policy.minimum_retrieval_confidence);
        if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) return [];
        const embed = new Supabase.ai.Session('gte-small');
        const vector = await embed.run(question, { mean_pool: true, normalize: true });
        const { data, error } = await service.rpc('coach_companion_match_chunks', {
          query_embedding: Array.from(vector), match_threshold: threshold, match_count: 6,
        });
        if (error || !Array.isArray(data)) return [];
        return data.filter(source => Number(source.similarity) >= threshold && typeof source.content === 'string');
      },
      generate: (context, sources) => generateAdvisorDraft(apiKey || '', context, sources),
      async finish(id, userId, draft, sources) {
        const { error } = await service.rpc('finish_wave2_advisor_generation', {
          p_request_id: id, p_user_id: userId, p_draft: draft,
          p_chunk_ids: sources.map(source => source.chunk_id),
          p_similarities: sources.map(source => Number(source.similarity)),
        });
        if (error) throw new Error('Advisor draft could not be saved');
      },
    },
  })(request);
});
