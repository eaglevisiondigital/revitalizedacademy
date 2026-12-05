-- The member can check whether the existing library has retrievable knowledge
-- without gaining access to the source or chunk tables.
create function private.my_ai_coach_knowledge_available()
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.full_member_access() or not exists (
    select 1
    from public.my_ai_advisor_usage
    where status = 'active'
  ) then
    raise exception 'Active membership with AI Coach access is required' using errcode = '42501';
  end if;

  -- Match the eligibility rules of the current Coach Companion retrieval path.
  return exists (
    select 1
    from public.coach_companion_knowledge_chunks chunk
    join public.coach_companion_knowledge_sources source on source.id = chunk.source_id
    where chunk.active
      and chunk.embedding is not null
      and source.status = 'approved'
  );
end;
$$;

create function public.get_my_ai_coach_chat()
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  knowledge_available boolean;
  history jsonb;
begin
  knowledge_available := private.my_ai_coach_knowledge_available();

  -- Apply the same requester boundary as my_companion_requests and match the
  -- signed-in member's contact. RLS remains in force for the history read.
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', recent.id, 'question', recent.question, 'created_at', recent.created_at
      ) order by recent.created_at, recent.id
    ),
    '[]'::jsonb
  ) into history
  from (
    select request.id, request.question, request.created_at
    from public.coach_companion_requests request
    join public.client_access access on access.contact_id = request.contact_id
      and access.user_id = request.requested_by_user_id
      and access.status = 'active'
    where request.requested_by_user_id = (select auth.uid())
    order by request.created_at desc, request.id desc
    limit 20
  ) recent;

  -- Historical responses lack verified founder-source provenance. No approved
  -- answer generation is connected, even when the library has approved chunks.
  return jsonb_build_object(
    'available', false,
    'status', case when knowledge_available then 'generation_unavailable' else 'knowledge_unavailable' end,
    'history', history
  );
end;
$$;

revoke all on function private.my_ai_coach_knowledge_available(), public.get_my_ai_coach_chat()
  from public, anon, authenticated, service_role;
grant execute on function private.my_ai_coach_knowledge_available(), public.get_my_ai_coach_chat()
  to authenticated;
