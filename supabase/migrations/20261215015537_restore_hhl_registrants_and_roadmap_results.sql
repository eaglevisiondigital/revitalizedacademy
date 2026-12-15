-- Apply once to the reconciled production schema before the #338 guest-session
-- and starting-score migrations. Both HHL signatures and the private Roadmap
-- store/reader must be absent. Fail atomically if another release added them.
BEGIN;

-- 21097c68f8315ee41037db0c05d6392aeb12ee1f
-- supabase/environment-migrations/hhl-preview/20261204014249_hhl_staff_registrants.sql
-- Include the private staff and contact scope checks behind the public wrapper.
create function private.hhl_staff_registrants(p_data jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $function$
declare
  page_size constant integer := 100;
  page_offset integer;
  can_review_unresolved boolean;
  result jsonb;
begin
  -- Use the same staff and contact scope as the existing event overview.
  if not private.hhl_staff_allowed(false) then
    raise exception 'event_access_denied' using errcode = '42501';
  end if;
  page_offset := coalesce((p_data->>'offset')::integer, 0);
  if page_offset < 0 then
    raise exception 'invalid_registrant_offset' using errcode = '22023';
  end if;
  -- Unresolved identities have no CRM scope. Preserve the Review Queue gate.
  can_review_unresolved := private.hhl_staff_allowed(true) and exists (
    select 1 from public.staff_access s where s.user_id = auth.uid() and s.contact_scope = 'all'
  );

  perform pg_catalog.pg_advisory_xact_lock_shared(pg_catalog.hashtextextended('hhl-privacy', 0));

  with scoped_registrations as materialized (
    select r.id, r.contact_id, r.session_id, r.registered_at, r.state, r.first_name, r.last_name, r.email
    from private.hhl_live_registrations r
    where (r.contact_id is not null and private.hhl_staff_allowed(false, r.contact_id))
      or (can_review_unresolved and r.contact_id is null and r.state = 'identity_review')
  ),
  next_session as (
    select s.id, s.starts_at
    from private.hhl_sessions s
    where s.status = 'published' and s.starts_at > now() and s.expired_at is null
    order by s.starts_at, s.id
    limit 1
  ),
  people as (
    select r.contact_id, null::uuid as registration_id, max(r.registered_at) as registered_at,
      count(*) as registered, null::text as name, null::text as email
    from scoped_registrations r
    where r.contact_id is not null
    group by r.contact_id
    union all
    select null, r.id, r.registered_at, 1, concat_ws(' ', r.first_name, r.last_name), r.email
    from scoped_registrations r
    where r.contact_id is null
  ),
  master_page as (
    select p.*
    from people p
    order by p.registered_at desc, p.contact_id, p.registration_id
    limit page_size offset page_offset
  ),
  next_registrations as (
    select r.*
    from scoped_registrations r
    join next_session s on s.id = r.session_id
    where r.contact_id is not null and r.state in ('pending', 'confirmed')
  ),
  next_people as (
    select r.contact_id, max(r.registered_at) as registered_at,
      case when bool_or(r.state = 'confirmed') then 'confirmed' else 'pending' end as status
    from next_registrations r
    group by r.contact_id
  ),
  attributed as (
    select r.contact_id, r.id as registration_id, r.registered_at,
      a.id as advocate_id, coalesce(nullif(trim(a.display_name), ''), a.referral_code) as name
    from scoped_registrations r
    join lateral (
      -- Retries reuse the registration's first pin, including a pin with no touch.
      select p.touch_id
      from private.hhl_requests q
      join private.affiliate_form_pins p on p.hhl_request_id = q.request_id
      where q.registration_id = r.id and p.source_surface = 'health-hope-live'
      order by p.created_at, p.id
      limit 1
    ) pin on true
    join private.affiliate_touches t on t.id = pin.touch_id
    join public.referral_profiles a on a.id = t.referral_profile_id
    where r.contact_id in (select p.contact_id from master_page p)
      or r.id in (select p.registration_id from master_page p)
      or r.id in (select n.id from next_registrations n)
  ),
  master_advocates as (
    select a.contact_id, case when a.contact_id is null then a.registration_id end as registration_id,
      a.advocate_id, a.name, max(a.registered_at) as last_registered_at
    from attributed a
    group by 1, 2, a.advocate_id, a.name
  ),
  next_advocates as (
    select a.contact_id, a.advocate_id, a.name, max(a.registered_at) as last_registered_at
    from attributed a
    join next_registrations r on r.id = a.registration_id
    group by a.contact_id, a.advocate_id, a.name
  ),
  totals as (
    select (select count(*) from people) as master_total, (select count(*) from next_people) as next_total
  )
  select jsonb_build_object(
    'total', t.master_total,
    'has_more', page_offset::bigint + page_size < t.master_total,
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'contact_id', p.contact_id, 'registration_id', p.registration_id,
        'name', coalesce(p.name, concat_ws(' ', c.first_name, c.last_name)),
        'email', coalesce(p.email, c.email),
        'registered_at', p.registered_at, 'registered', p.registered,
        'advocates', coalesce((
          select jsonb_agg(jsonb_build_object('name', a.name) order by a.last_registered_at desc, a.advocate_id)
          from master_advocates a
          where a.contact_id = p.contact_id or a.registration_id = p.registration_id
        ), '[]'::jsonb)
      ) order by p.registered_at desc, p.contact_id, p.registration_id)
      from master_page p left join public.contacts c on c.id = p.contact_id
    ), '[]'::jsonb),
    'next_session', (select to_jsonb(s) from next_session s),
    'next_total', t.next_total,
    'next_people', coalesce((
      select jsonb_agg(jsonb_build_object(
        'contact_id', c.id, 'name', concat_ws(' ', c.first_name, c.last_name), 'email', c.email,
        'registered_at', p.registered_at, 'status', p.status,
        'advocates', coalesce((
          select jsonb_agg(jsonb_build_object('name', a.name) order by a.last_registered_at desc, a.advocate_id)
          from next_advocates a where a.contact_id = c.id
        ), '[]'::jsonb)
      ) order by c.last_name, c.first_name, c.id)
      from next_people p join public.contacts c on c.id = p.contact_id
    ), '[]'::jsonb)
  ) into result
  from totals t;

  return result;
end;
$function$;

create function public.hhl_staff_registrants(p_data jsonb default '{}'::jsonb)
returns jsonb
language sql
security invoker
set search_path = ''
as $function$
  select private.hhl_staff_registrants(p_data);
$function$;

revoke all on function private.hhl_staff_registrants(jsonb), public.hhl_staff_registrants(jsonb)
  from public, anon, authenticated, service_role;
grant execute on function private.hhl_staff_registrants(jsonb), public.hhl_staff_registrants(jsonb)
  to authenticated;

-- e580e61008e7136038d87b147645aaf4be7d0a10
-- supabase/migrations/20261208212313_client_vitality_roadmap_issued_snapshot.sql:3-87
-- Include the reader's missing table and release protections. Leave the separate
-- get_my_client_roadmap RPC unchanged and do not seed any issued data.
-- The member Roadmap accepts only already issued presentation data. This
-- private version store follows the staged Roadmap release foundation. It has
-- no writer API and does not read or release internal founder-review drafts.
CREATE TABLE private.vitality_roadmap_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.vitality_reports(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  source_workflow_id uuid REFERENCES public.workflow_records(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'needs_clarification', 'under_review', 'approved', 'released')),
  scoring_version text,
  approved_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(approved_snapshot) = 'object'),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, version),
  CHECK (state NOT IN ('approved', 'released') OR (
    approved_by IS NOT NULL AND approved_at IS NOT NULL AND nullif(btrim(scoring_version), '') IS NOT NULL
  )),
  CHECK (state <> 'released' OR (released_at IS NOT NULL AND approved_at <= released_at))
);

ALTER TABLE private.vitality_roadmap_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.vitality_roadmap_versions FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.freeze_released_vitality_roadmap_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'A released Vitality Roadmap version is immutable' USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION private.freeze_released_vitality_roadmap_version() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER freeze_released_vitality_roadmap_version
  BEFORE UPDATE ON private.vitality_roadmap_versions
  FOR EACH ROW WHEN (OLD.state = 'released')
  EXECUTE FUNCTION private.freeze_released_vitality_roadmap_version();

-- Project only the member-facing values. Internal assessment evidence, review
-- notes, source references and arbitrary snapshot keys cannot leave this API.
CREATE FUNCTION private.client_roadmap_issued_results(p_report_id uuid, p_contact_id uuid, p_workflow_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH issued AS (
    SELECT approved_snapshot AS snapshot
    FROM private.vitality_roadmap_versions
    WHERE report_id = p_report_id AND contact_id = p_contact_id
      AND source_workflow_id IS NOT DISTINCT FROM p_workflow_id
      AND state = 'released' AND released_at <= statement_timestamp()
    ORDER BY version DESC
    LIMIT 1
  )
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'score', CASE WHEN jsonb_typeof(snapshot->'score') = 'number'
      AND snapshot->'score' BETWEEN '0'::jsonb AND '100'::jsonb THEN snapshot->'score' END,
    'chart', (
      SELECT jsonb_agg(jsonb_build_object(
        'label', left(btrim(entry->>'label'), 120), 'score', entry->'score'
      ) ORDER BY sorted.position)
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(snapshot->'chart') = 'array' THEN snapshot->'chart' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS sorted(entry, position)
      WHERE sorted.position <= 12 AND jsonb_typeof(entry->'label') = 'string'
        AND nullif(btrim(entry->>'label'), '') IS NOT NULL
        AND jsonb_typeof(entry->'score') = 'number' AND entry->'score' BETWEEN '0'::jsonb AND '100'::jsonb
    ),
    'recommendations', (
      SELECT jsonb_agg(jsonb_build_object(
        'title', left(btrim(entry->>'title'), 140),
        'description', CASE WHEN jsonb_typeof(entry->'description') = 'string'
          THEN left(btrim(entry->>'description'), 2000) END
      ) ORDER BY sorted.position)
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(snapshot->'recommendations') = 'array' THEN snapshot->'recommendations' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS sorted(entry, position)
      WHERE sorted.position <= 20 AND jsonb_typeof(entry->'title') = 'string'
        AND nullif(btrim(entry->>'title'), '') IS NOT NULL
    )
  ))
  FROM issued;
$$;

REVOKE ALL ON FUNCTION private.client_roadmap_issued_results(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
