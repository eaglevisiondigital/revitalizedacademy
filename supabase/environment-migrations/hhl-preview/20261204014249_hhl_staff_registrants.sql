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
