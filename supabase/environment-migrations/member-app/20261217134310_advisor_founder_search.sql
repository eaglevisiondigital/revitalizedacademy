-- TEST preview. Add extractive search alongside the existing member history
-- and reviewed-generation paths. No changes to content, approvals or grants on tables.
begin;
set local lock_timeout = '3s';

create index advisor_active_english_idx on public.coach_companion_knowledge_chunks
  using gin (to_tsvector('english', content)) where active and embedding is not null;

-- Bound which parts of a founder article can be quoted automatically. The
-- numbers are character offsets in the approved source, not stored answers.
-- A revision must receive a new inclusion check before its passages can appear.
create view private.advisor_passages with (security_invoker=true) as
with selection(position, source_key, digest, author, first_char, chars, topic, suggestion) as (
  values
  (1, 'cl29-20261208-health-library-09', '4f12b35c9655e72188e38d2658d37b8006e2dc0560d58f5d4d1432a51d24dca9', 'Elle Oliver', 179, 241, 'Movement', 'How do flexibility and mobility differ?'),
  (2, 'cl29-20261208-research-collection-09', '02078f6756840d35824e65aeeeb22d2c5cfba87c0abb5d6de04b014dfb83896e', 'Elle Oliver', 74, 256, 'Movement', 'What makes exercise different from physical activity?'),
  (3, 'cl29-20261208-health-library-08', '88ae538095707419d14c5764e496047446b5113132b497ec9191ce4480c217ab', 'Elle Oliver', 544, 210, 'Movement', 'How do muscles get energy when we move?'),
  (4, 'cl29-20261208-health-library-11', '9fc2cdb26c4d1248ac78b529e2f8e766ab6143c7aee9ab0647d055c00f72b682', 'Elle Oliver', 200, 137, 'Mindset', 'How can values help improve self-image?'),
  (5, 'cl29-20261208-research-collection-04', '8009633b074d8d3b08bec3ee949c0b85e67243fd494fe85006ea9fbb4867a356', 'Elle Oliver', 1, 93, 'Mindset', 'What is self-talk?'),
  (6, 'cl29-20261208-health-library-02', 'b7808835e8eff45cfe6ed0a163d7ea9664ab8fb4276864d352a31756de50bc95', 'Elle Oliver', 442, 220, 'Mindset', 'How are thoughts and feelings related?'),
  (7, 'cl29-20261208-health-library-01', '50b3ae37de7e386a975c9a16fe971b838877eb2235568a8ee5a3ab1f70fe6303', 'Elle Oliver', 1012, 155, 'Mindset', 'How does stress relate to productivity?'),
  (8, 'cl29-20261208-research-collection-02', 'edc5beb25e9dd5106634702efb7d16e741c5b4a8562ddc395ac91a3ed9b12612', 'Elle Oliver', 934, 167, 'Mindset', 'What are some examples of chronic stress?'),
  (9, 'cl29-20261208-health-library-06', '2333faa0ef9885a63737211a6527a3b87b3129666850da10c62d77a5fd589086', 'Elle Oliver', 598, 177, 'Daily life', 'What does holistic hygiene involve?'),
  (10, 'cl29-20261208-research-collection-03', 'bae9cb93fe76c3e0301f746a2dce426de036b495d29b540f7aa87cee001ea676', 'Elle Oliver', 1, 97, 'Daily life', 'How does the Academy define healing?'),
  (11, 'cl29-20261208-research-collection-03', 'bae9cb93fe76c3e0301f746a2dce426de036b495d29b540f7aa87cee001ea676', 'Elle Oliver', 840, 331, 'Daily life', 'What are the six areas of health?'),
  (12, 'cl29-20261208-health-library-03', '5e04e1e7a01b6ffb5b91571245a61e4aeb28049c59737b39ad0d8481432f3667', 'Elle Oliver', 88, 334, 'Daily life', 'Why does compassion matter?'),
  (13, 'cl29-20261208-health-library-05', '66ecb2591e53dd88c038ed08026923d086f516445ed0a8e207b7185703c93a6f', 'Elle Oliver', 573, 139, 'Nutrition', 'What does digestible food mean?'),
  (14, 'cl29-20261208-research-collection-09', '02078f6756840d35824e65aeeeb22d2c5cfba87c0abb5d6de04b014dfb83896e', 'Elle Oliver', 1, 71, 'Nutrition', 'What is the gut microbiome?'),
  (15, 'cl29-20261208-research-collection-08', '0abad04222518faee5bb6879653e9f59481f2bd277f985e1f2d99bfcca9ae82f', 'Justyn Oliver', 311, 99, 'Nutrition', 'What is glyphosate?')
)
select p.position, p.author, p.topic, p.suggestion, k.title, k.version,
       c.id chunk_id, c.content,
       substr(k.content_text, p.first_char, p.chars) quotation
from selection p
join public.coach_companion_knowledge_sources k on k.source_key = p.source_key
join public.coach_companion_knowledge_chunks c on c.source_id = k.id
where k.status='approved' and k.approved_at <= now() and k.ingestion_status='ready'
  and (k.review_due_at is null or k.review_due_at > now())
  and k.metadata->>'founder' = p.author
  and k.metadata->>'approval_provenance' = 'RVA Client 31 round request'
  and k.metadata->>'extracted_text_sha256' = p.digest
  and encode(sha256(convert_to(k.content_text,'UTF8')),'hex') = p.digest
  and k.content_checksum = md5(k.content_text)
  and k.last_ingested_at >= greatest(k.updated_at, k.approved_at)
  and c.active and c.embedding is not null
  and c.embedding_updated_at >= greatest(k.last_ingested_at, c.updated_at)
  and strpos(k.content_text, c.content) > 0
  and strpos(c.content, substr(k.content_text, p.first_char, p.chars)) > 0;
revoke all on private.advisor_passages from public, anon, authenticated, service_role;

-- Only the signed-in contact may spend its own Advisor allowance. Reuse
-- existing usage receipts for retries without storing the query or a draft.
create function private.member_advisor_search(p_question text, p_request uuid)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare
  actor uuid := auth.uid();
  member record;
  normalized text := lower(btrim(p_question));
  search tsquery;
  hit record;
  previous jsonb;
  fingerprint text;
  choices jsonb;
  usage jsonb;
begin
  if actor is null or private.my_ai_coach_knowledge_available() is not true then
    raise insufficient_privilege;
  end if;
  select a.membership_id, a.contact_id, left(btrim(c.first_name),40) first_name
  into member
  from public.client_access a
  join public.my_ai_advisor_usage u on u.membership_id=a.membership_id and u.status='active'
  join public.contacts c on c.id=a.contact_id
  join public.client_memberships m on m.id=a.membership_id and m.status='active'
  join public.journey_enrollment_activations j on j.id=m.activation_id and j.access_status='active'
  where a.user_id=actor and a.status='active' and not a.needs_onboarding_claim
    and private.enrollment_gates_complete(j)
  order by a.updated_at desc limit 1;
  if not found then raise insufficient_privilege; end if;

  if p_question is null and p_request is null then
    select jsonb_agg(jsonb_build_object('topic',topic,'question',suggestion) order by position)
    into choices from (select distinct position,topic,suggestion from private.advisor_passages) opening;
    return jsonb_build_object('first_name',member.first_name,'choices',coalesce(choices,'[]'::jsonb));
  end if;
  if p_request is null or p_question is null or char_length(p_question)>500
     or char_length(normalized)<2 then raise invalid_parameter_value; end if;

  -- Literal educational excerpts only. Never interpret personal symptoms or
  -- advise on medication. Unknown topics and unsupported qualifiers fail closed.
  if normalized ~ '\m(diagnos\w*|symptom\w*|hurt\w*|pain\w*|illness\w*|disease\w*|sick|medic\w*|drug\w*|dose\w*|dosage\w*|treat\w*|cure\w*|prescri\w*|supplement\w*|injur\w*|pregnan\w*|emergency|suicid\w*|urgent)\M' then
    return jsonb_build_object('status','clinical');
  end if;
  search := plainto_tsquery('english',regexp_replace(normalized,
    '\m(revitalized|academy|elle|justyn|oliver|tell|explain|please|give|say|says|help|know|understand|define|mean|means|definition|describe|describes|difference|different|differ|compare|versus|vs|related|relate|involve|matter|makes|get|way|learn|teach|teaches|affect)\M',' ','g'));
  if numnode(search)=0 then return jsonb_build_object('status','unsupported'); end if;

  fingerprint := encode(sha256(convert_to(normalized,'UTF8')),'hex');
  perform pg_advisory_xact_lock(hashtextextended(actor::text||':'||p_request::text,0));
  select e.metadata into previous from public.coach_companion_usage_events e
  where e.user_id=actor and e.membership_id=member.membership_id and e.contact_id=member.contact_id
    and e.event_type='retrieval_completed' and e.metadata->>'advisor_search'=p_request::text;
  if previous is not null and previous->>'fingerprint' is distinct from fingerprint then
    raise invalid_parameter_value;
  end if;

  select title, author, version, quotation, chunk_id, position into hit
  from private.advisor_passages
  where to_tsvector('english', content) @@ search
    and to_tsvector('english', quotation || ' ' || suggestion) @@ search
    and (previous is null or previous->>'passage'=position::text)
  order by ts_rank_cd(to_tsvector('english',quotation),search) desc, position, chunk_id limit 1;
  if not found then return jsonb_build_object('status','unsupported'); end if;
  if previous is null then
    usage := private.consume_ai_advisor_entitlement(member.membership_id);
    insert into public.coach_companion_usage_events(membership_id,contact_id,user_id,event_type,metadata)
    values(member.membership_id, member.contact_id,actor,'retrieval_completed',
      jsonb_build_object('advisor_search',p_request,'fingerprint',fingerprint,'passage',hit.position,
                         'chunk',hit.chunk_id,'usage',usage));
  end if;
  return jsonb_build_object('status','quoted','answer',hit.quotation,'title',hit.title,
                            'author',hit.author,'version',hit.version);
end;
$$;

create function public.search_my_advisor_knowledge(p_question text, p_request uuid)
returns jsonb language sql volatile security invoker set search_path='' as $$
  select private.member_advisor_search(p_question,p_request);
$$;
revoke all on function private.member_advisor_search(text,uuid),
  public.search_my_advisor_knowledge(text,uuid) from public, anon, authenticated, service_role;
grant execute on function private.member_advisor_search(text,uuid),
  public.search_my_advisor_knowledge(text,uuid) to authenticated;
commit;
