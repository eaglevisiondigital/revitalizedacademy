begin;

-- Opt the two-party defaults into the dedicated member booking catalog.
update public.scheduling_purposes
set bookable_by = array_append(bookable_by,'client')
where purpose_key in ('meet_and_greet','consultation') and not ('client' = any(bookable_by));

update public.scheduling_purposes
set description = case purpose_key
  when 'three_way_call' then 'Introduce a client to a scheduling host with their Health Advocate present.'
  when 'meet_and_greet' then 'An introductory call with a scheduling host.'
  when 'consultation' then 'A focused discussion with a scheduling host.'
end
where (purpose_key,description) in (
  ('three_way_call','Introduce a client to a founder with their Health Advocate present.'),
  ('meet_and_greet','An introductory call with a founder.'),
  ('consultation','A focused discussion with a founder.')
);

create function private.scheduling_is_member_advocate_purpose(p_purpose public.scheduling_purposes)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_purpose.active and 'client' = any(p_purpose.bookable_by)
    and p_purpose.purpose_key in ('three_way_call','meet_and_greet','consultation'),false)
$$;

-- A Health Advocate can approve their own verified referrals as bookers. A
-- scheduling-host assignment alone never exposes the wider member directory.
create function private.scheduling_advocate_member_bookers(p_host uuid,p_member uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select distinct ca.user_id,m.member_name
  from public.scheduling_hosts h
  join public.referral_profiles rp on rp.user_id = h.user_id and rp.status = 'active'
  join public.referrals r on r.referrer_contact_id = rp.contact_id and r.status not in ('cancelled','ineligible')
  join public.client_access ca on ca.contact_id = r.referred_contact_id and ca.status = 'active'
  cross join lateral private.scheduling_member_identity(ca.user_id) m
  where h.user_id = p_host and h.host_type = 'team' and h.identity_kind = 'advocate'
    and private.scheduling_active_host(h.user_id)
    and ca.user_id <> h.user_id and (p_member is null or ca.user_id = p_member)
    and m.contact_id = r.referred_contact_id
$$;

create function private.scheduling_can_book_member_advocate(p_host uuid,p_member uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1
    from private.scheduling_booker_preferences b
    where b.host_user_id = p_host and b.booker_user_id = p_member and b.enabled
      and exists (select 1 from private.scheduling_advocate_member_bookers(p_host,p_member))
  )
$$;

revoke all on function private.scheduling_is_member_advocate_purpose(public.scheduling_purposes),
  private.scheduling_advocate_member_bookers(uuid,uuid),
  private.scheduling_can_book_member_advocate(uuid,uuid) from public,anon,authenticated;

create or replace function private.scheduling_host_bookers(p_host uuid)
returns table(user_id uuid,display_name text) language sql stable set search_path = '' as $$
  select b.user_id,coalesce(b.display_name,'Booker')
  from private.scheduling_coach_bookers(p_host) b
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'coach')
    and not exists (select 1 from public.scheduling_hosts h where h.user_id = b.user_id and h.host_type = 'founder' and h.active)
  union
  select a.user_id,a.display_name
  from private.project_task_advocates(p_host,true) a
  where exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select s.user_id,coalesce(nullif(btrim(s.display_name),''),'Staff member')
  from public.staff_access s
  where s.user_id <> p_host and s.status = 'active' and s.onboarding_status = 'complete'
    and (s.role in ('owner','admin','coach') or exists (
      select 1 from public.scheduling_hosts h where h.user_id = s.user_id and h.host_type = 'founder' and h.active
    ))
    and exists (select 1 from public.scheduling_hosts h where h.user_id = p_host and h.host_type = 'founder')
  union
  select b.booker_user_id,coalesce(nullif(btrim(s.display_name),''),a.display_name,'Staff member')
  from public.scheduling_hosts h
  join private.scheduling_booker_preferences b on b.host_user_id = h.user_id
  left join public.staff_access s on s.user_id = b.booker_user_id and s.status = 'active' and s.onboarding_status = 'complete'
  left join private.project_task_advocates(p_host,true) a on a.user_id = b.booker_user_id
  where h.user_id = p_host and h.host_type = 'team' and b.booker_user_id <> p_host
    and (s.user_id is not null or a.user_id is not null)
  union
  select m.user_id,m.display_name
  from private.scheduling_advocate_member_bookers(p_host,null) m
$$;

create or replace function private.scheduling_hosts_for(purpose public.scheduling_purposes,selected_host uuid)
returns table(user_id uuid, display_name text, host_type text, time_zone text)
language sql stable security definer set search_path = '' as $$
  select h.user_id,h.display_name,h.host_type,h.time_zone
  from private.scheduling_rostered_hosts(selected_host) h
  where case when cardinality(purpose.eligible_host_ids) = 0 then
    h.host_type = 'founder' or (
      h.host_type = 'team' and private.scheduling_is_member_advocate_purpose(purpose)
      and private.scheduling_can_book_member_advocate(h.user_id,private.scheduling_actor())
    )
  else h.user_id = any(purpose.eligible_host_ids) end
$$;

create or replace function private.scheduling_booker_is_eligible(
  p_purpose public.scheduling_purposes,p_host uuid,p_host_type text
)
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_actor() is not null and (
    (p_host_type = 'coach' and private.scheduling_is_founder())
    or (
      private.scheduling_booker_is_enabled(p_host,private.scheduling_actor())
      and case when p_host_type = 'coach' then
        private.scheduling_can_book_purpose(p_purpose.bookable_by)
          and exists (select 1 from private.scheduling_coach_bookers(p_host) b
            where b.user_id = private.scheduling_actor())
      else private.scheduling_can_book_as(p_purpose.bookable_by) or (
        p_host_type = 'team' and private.scheduling_is_member_advocate_purpose(p_purpose)
        and exists (select 1 from private.scheduling_advocate_member_bookers(p_host,private.scheduling_actor()))
      ) end
    )
  )
$$;

create or replace function private.scheduling_member_three_way_host(
  p_host uuid, p_host_type text, p_member uuid
)
returns boolean language sql stable set search_path = '' as $$
  select private.scheduling_booker_is_enabled(p_host,p_member) and (
    p_host_type = 'founder'
    or (p_host_type = 'team' and exists (select 1 from private.scheduling_advocate_member_bookers(p_host,p_member)))
    or (p_host_type = 'coach' and exists (
      select 1 from private.scheduling_coach_bookers(p_host) b where b.user_id = p_member
    ))
  )
$$;

create or replace function private.scheduling_member_hosts(
  p_purpose public.scheduling_purposes,p_member uuid,p_host uuid
)
returns table (user_id uuid,display_name text,host_type text,time_zone text)
language sql stable set search_path = '' as $$
  select h.*
  from private.scheduling_hosts_for(p_purpose,p_host) h
  cross join private.scheduling_member_identity(p_member) m
  where p_purpose.active and 'client' = any(p_purpose.bookable_by)
    and case when private.scheduling_member_three_way(p_purpose) then
      private.scheduling_member_three_way_host(h.user_id,h.host_type,p_member)
      and h.user_id is distinct from private.scheduling_member_primary_coach(m.contact_id)
    else not ('advocate' = any(p_purpose.required_participants))
      and (
        (h.host_type = 'coach' and private.scheduling_booker_is_eligible(p_purpose,h.user_id,h.host_type))
        or (h.host_type = 'team' and private.scheduling_is_member_advocate_purpose(p_purpose)
          and private.scheduling_can_book_member_advocate(h.user_id,p_member))
      )
    end
$$;

create or replace function private.scheduling_booking(
  p_purpose_id uuid,p_host_user_id uuid,p_starts_at timestamptz,p_details jsonb
)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := private.scheduling_actor();
  purpose public.scheduling_purposes;
begin
  -- Check the member identity under the same purpose and host locks used by
  -- booking, so a concurrent change cannot enable the member path afterward.
  perform pg_advisory_xact_lock_shared(127941,hashtext(p_purpose_id::text));
  perform pg_advisory_xact_lock(127942,hashtext(p_host_user_id::text));
  select * into purpose from public.scheduling_purposes p where p.id = p_purpose_id;
  if private.scheduling_is_member_advocate_purpose(purpose)
    and (cardinality(purpose.eligible_host_ids) = 0 or private.scheduling_can_book_as(purpose.bookable_by) is not true)
    and private.scheduling_can_book_member_advocate(p_host_user_id,actor)
    and not exists (
      select 1 from private.scheduling_member_identity(actor) m
      where btrim(p_details->>'client_name') = m.member_name
        and lower(btrim(p_details->>'client_email')) = lower(m.member_email)
    ) then
    raise exception 'MEMBER_SCHEDULING_REQUIRED' using errcode = '42501';
  end if;
  return private.scheduling_create_booking(p_purpose_id,p_host_user_id,p_starts_at,p_details,false,null,false);
end;
$$;

create or replace function private.scheduling_confirm_with_advocate(
  booking public.scheduling_bookings,client_user uuid,required_participants text[],follow_up_tasks jsonb,reminders jsonb,advocate_participant uuid
)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name,email)
  values (booking.id,'host',booking.host_user_id,booking.host_name,null),
         (booking.id,'client',client_user,booking.client_name,booking.client_email);
  if 'advocate' = any(required_participants) then
    insert into public.scheduling_booking_participants(booking_id,participant_role,user_id,display_name)
    values (booking.id,'advocate',advocate_participant,coalesce(
      (select a.display_name from public.scheduling_advocates a where a.user_id = advocate_participant),
      (select s.display_name from public.staff_access s where s.user_id = advocate_participant),
      'Health Advocate'
    ));
  end if;

  insert into public.scheduling_booking_tasks(booking_id,assigned_to,title,due_at,instructions)
  select booking.id,
         case
           when task->>'assignee_role' = 'host' then booking.host_user_id
           -- A member who booked their own two-party call is not its Health Advocate.
           when client_user = booking.advocate_user_id and client_user = advocate_participant
             and not ('advocate' = any(required_participants)) then booking.host_user_id
           else advocate_participant
         end,
         task->>'title',booking.ends_at + make_interval(mins => (task->>'due_offset_minutes')::int),
         nullif(task->>'instructions','')
  from jsonb_array_elements(follow_up_tasks) task;

  insert into public.member_notifications(user_id,notification_type,title,body,link_url,source_type,source_id)
  select recipient,'scheduling_booking_confirmed',booking.purpose_title || ' confirmed',
         'Your call is scheduled for ' || to_char(booking.starts_at at time zone booking.time_zone,'Mon FMDD, YYYY at FMHH12:MI AM')
         || ' (' || booking.time_zone || ').',
         case
           when recipient = booking.host_user_id then '/portal/#calendar'
           when recipient = client_user and client_user = booking.advocate_user_id
             and advocate_participant <> client_user then '/portal/scheduling.html'
           when recipient in (booking.advocate_user_id,advocate_participant) then '/portal/scheduling.html'
           else '/member/'
         end,
         'scheduling_booking',booking.id
  from (select distinct recipient from unnest(array[booking.advocate_user_id,booking.host_user_id,client_user,advocate_participant]) recipient
        where recipient is not null) confirmed;

  insert into private.scheduling_reminders(booking_id,user_id,due_at)
  select distinct booking.id,recipient,booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int)
  from jsonb_array_elements(reminders) reminder
  cross join unnest(array[booking.advocate_user_id,booking.host_user_id,client_user,advocate_participant]) recipient
  where recipient is not null and booking.starts_at - make_interval(mins => (reminder->>'minutes_before')::int) > statement_timestamp();

end;
$$;

notify pgrst, 'reload schema';

commit;
