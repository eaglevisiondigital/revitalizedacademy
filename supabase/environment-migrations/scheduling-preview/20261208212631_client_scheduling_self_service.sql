begin;

-- Reuse the scheduling engine's availability, reservations, role and coach-assignment checks.
create function private.scheduling_member_book(
  p_purpose_id uuid, p_host_user_id uuid, p_starts_at timestamptz, p_answers jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  member_email text;
  member_name text;
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));
  if p_host_user_id is null or not exists (
    select 1 from public.scheduling_purposes p
    cross join lateral private.scheduling_hosts_for(p,p_host_user_id) h
    where p.id = p_purpose_id and p.active and 'client' = any(p.bookable_by)
      and not ('advocate' = any(p.required_participants)) and h.host_type = 'coach'
      and private.scheduling_booker_is_eligible(p,h.user_id,h.host_type)
  ) then
    raise exception 'PURPOSE_UNAVAILABLE' using errcode = '42501';
  end if;
  select u.email,coalesce(nullif(btrim(concat_ws(' ',c.first_name,c.last_name)),''),'Member')
  into member_email, member_name
  from auth.users u join public.client_access ca on ca.user_id = u.id
  join public.contacts c on c.id = ca.contact_id
  where u.id = actor and u.email_confirmed_at is not null and ca.status = 'active'
  order by ca.contact_id limit 1;
  if member_email is null then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  return private.scheduling_booking(p_purpose_id,p_host_user_id,p_starts_at,jsonb_build_object(
    'client_name',member_name,'client_email',member_email,'answers',coalesce(p_answers,'{}'::jsonb)
  ));
end;
$$;

create function private.scheduling_member_workspace()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'purposes',(
      select coalesce(jsonb_agg(purpose.value || jsonb_build_object('hosts',hosts.value) order by p.title,p.id), '[]'::jsonb)
      from jsonb_array_elements(private.scheduling_list_purposes()) purpose(value)
      join public.scheduling_purposes p on p.id = (purpose.value->>'id')::uuid
      cross join lateral (
        select coalesce(jsonb_agg(host.value order by host.value->>'display_name'),'[]'::jsonb) value
        from jsonb_array_elements(purpose.value->'hosts') host(value)
        where host.value->>'host_type' = 'coach'
      ) hosts
      where 'client' = any(p.bookable_by) and not ('advocate' = any(p.required_participants))
        and jsonb_array_length(hosts.value) > 0
    ),
    'appointments',(
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',b.id,'purpose_id',b.purpose_id,'title',b.purpose_title,'host_id',b.host_user_id,
        'host_name',b.host_name,'starts_at',b.starts_at,'ends_at',b.ends_at,'status',b.status,
        'location',case when b.status = 'scheduled' then b.location end,
        'meeting_url',case when b.status = 'scheduled' and b.meeting_url ~ '^https://[^[:space:]]+$'
          then b.meeting_url end,
        'can_manage',b.advocate_user_id = actor and b.starts_at > statement_timestamp()
      ) order by b.starts_at,b.id),'[]'::jsonb)
      from public.scheduling_bookings b
      where b.ends_at > statement_timestamp() and b.status in ('requested','scheduled')
        and (
          exists (select 1 from public.scheduling_booking_participants s
            where s.booking_id = b.id and s.participant_role = 'client' and s.user_id = actor)
          or (b.advocate_user_id = actor and exists (
            select 1 from private.scheduling_request_payloads p
            where p.booking_id = b.id and p.client_user_id = actor
          ))
        )
    )
  );
end;
$$;

create function private.scheduling_member_change(p_booking_id uuid, p_starts_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  booking public.scheduling_bookings;
  replacement jsonb;
begin
  if actor is null or private.full_member_access() is not true then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  select b.* into booking from public.scheduling_bookings b
  where b.id = p_booking_id and b.advocate_user_id = actor;
  if not found then
    raise exception 'APPOINTMENT_UNAVAILABLE' using errcode = '42501';
  end if;

  -- Use the engine's purpose-then-host lock order before changing a reservation.
  perform pg_advisory_xact_lock_shared(127941,hashtext(booking.purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(booking.host_user_id::text));
  update public.scheduling_bookings b
  set status = 'cancelled',status_note = case when p_starts_at is null then 'Cancelled by member'
    else 'Rescheduled by member' end,updated_at = clock_timestamp()
  where b.id = booking.id and b.status in ('requested','scheduled') and b.advocate_user_id = actor
    and b.starts_at > clock_timestamp() and (
      exists (select 1 from public.scheduling_booking_participants s
        where s.booking_id = b.id and s.participant_role = 'client' and s.user_id = actor)
      or exists (select 1 from private.scheduling_request_payloads p
        where p.booking_id = b.id and p.client_user_id = actor)
    )
  returning b.* into booking;
  if not found then
    raise exception 'APPOINTMENT_UNAVAILABLE' using errcode = '42501';
  end if;
  delete from private.scheduling_request_payloads where booking_id = booking.id;
  delete from private.scheduling_reminders where booking_id = booking.id and queued_at is null;

  if p_starts_at is not null then
    if p_starts_at = booking.starts_at then
      raise exception 'CHOOSE_ANOTHER_TIME' using errcode = '22023';
    end if;
    replacement := private.scheduling_member_book(booking.purpose_id,booking.host_user_id,p_starts_at,booking.answers);
    if replacement->>'status' is distinct from 'scheduled' then
      raise exception 'RESCHEDULE_REQUIRES_OPEN_SLOT' using errcode = '22023';
    end if;
  end if;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  values (booking.host_user_id,'scheduling_booking_cancelled',
    case when p_starts_at is null then 'Appointment cancelled' else 'Appointment rescheduled' end,
    booking.purpose_title || ' · ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD at FMHH12:MI AM'),
    '/portal/#calendar','scheduling_booking',booking.id)
  on conflict (user_id,notification_type,source_type,source_id) where source_id is not null do nothing;

  return coalesce(replacement,jsonb_build_object('id',booking.id,'status','cancelled'));
end;
$$;

create function public.rva_scheduling_member_workspace()
returns jsonb language sql stable security invoker set search_path = '' as $$
  select private.scheduling_member_workspace()
$$;
create function public.rva_scheduling_member_book(
  p_purpose_id uuid, p_host_user_id uuid, p_starts_at timestamptz, p_answers jsonb default '{}'::jsonb
)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.scheduling_member_book(p_purpose_id,p_host_user_id,p_starts_at,p_answers)
$$;
create function public.rva_scheduling_member_change(p_booking_id uuid, p_starts_at timestamptz default null)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.scheduling_member_change(p_booking_id,p_starts_at)
$$;

revoke all on function
  private.scheduling_member_workspace(), public.rva_scheduling_member_workspace(),
  private.scheduling_member_book(uuid,uuid,timestamptz,jsonb), public.rva_scheduling_member_book(uuid,uuid,timestamptz,jsonb),
  private.scheduling_member_change(uuid,timestamptz), public.rva_scheduling_member_change(uuid,timestamptz)
from public,anon,authenticated;
grant execute on function
  private.scheduling_member_workspace(), public.rva_scheduling_member_workspace(),
  private.scheduling_member_book(uuid,uuid,timestamptz,jsonb), public.rva_scheduling_member_book(uuid,uuid,timestamptz,jsonb),
  private.scheduling_member_change(uuid,timestamptz), public.rva_scheduling_member_change(uuid,timestamptz)
to authenticated;

commit;
