begin;

create table private.wave2_workout_zone_preferences (
  contact_id uuid primary key references public.contacts (id) on delete cascade,
  cutoffs integer[] not null,
  constraint wave2_workout_zone_cutoffs check (coalesce(
    array_ndims(cutoffs) = 1 and array_lower(cutoffs, 1) = 1 and array_upper(cutoffs, 1) = 4
    and cutoffs[1] >= 2 and cutoffs[1] < cutoffs[2] and cutoffs[2] < cutoffs[3]
    and cutoffs[3] < cutoffs[4] and cutoffs[4] <= 300, false))
);

alter table private.wave2_workout_zone_preferences enable row level security;
revoke all on table private.wave2_workout_zone_preferences from public, anon, authenticated;

-- Preserve distinct workout samples and daily averages at the same timestamp.
create unique index wave2_entered_workout_pulse_at
  on public.progress_entries (contact_id, recorded_at)
  where metric_key = 'workout_heart_rate' and source = 'member'
    and metadata->>'wave2_device_source' = 'manual_workout';

create function public.set_my_wave2_workout_zones(p_cutoffs integer[])
returns void language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
begin
  if p_cutoffs is null then
    delete from private.wave2_workout_zone_preferences where contact_id = client_contact;
    return;
  end if;

  insert into private.wave2_workout_zone_preferences (contact_id, cutoffs)
  values (client_contact, p_cutoffs)
  on conflict (contact_id) do update set cutoffs = excluded.cutoffs;
end;
$$;

create function public.save_my_wave2_workout_pulse(p_bpm numeric, p_recorded_at timestamptz)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  reader uuid := (select auth.uid());
  client_membership uuid;
begin
  if p_bpm is null or p_bpm not between 1 and 300 or p_recorded_at is null
    or p_recorded_at not between now() - interval '30 days' and now() then
    raise exception 'Enter a pulse from 1 to 300 bpm and a time in the past 30 days' using errcode = '22023';
  end if;

  select access.membership_id into client_membership
  from public.client_access access
  where access.user_id = reader and access.contact_id = client_contact and access.status = 'active'
  order by access.updated_at desc, access.membership_id limit 1;

  insert into public.progress_entries as stored
    (contact_id, membership_id, metric_key, value_numeric, recorded_at, source, created_by, metadata)
  values (client_contact, client_membership, 'workout_heart_rate', p_bpm, p_recorded_at, 'member', reader,
    jsonb_build_object('wave2_device_source', 'manual_workout'))
  on conflict (contact_id, recorded_at)
    where metric_key = 'workout_heart_rate' and source = 'member'
      and metadata->>'wave2_device_source' = 'manual_workout'
  do update set value_numeric = excluded.value_numeric, membership_id = excluded.membership_id
    where (stored.value_numeric, stored.membership_id) is distinct from (excluded.value_numeric, excluded.membership_id);
end;
$$;

create function private.wave2_workout_zones_for_contact(p_contact_id uuid)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare
  personal_cutoffs integer[];
begin
  select cutoffs into personal_cutoffs
  from private.wave2_workout_zone_preferences where contact_id = p_contact_id;

  return (
    with samples as (
      select entry.id, entry.value_numeric as bpm, entry.recorded_at,
        case entry.source when 'member' then 'entered' else 'device' end as source,
        case when entry.source = 'integration' then entry.metadata->>'provider_key' end as provider
      from public.progress_entries entry
      where entry.contact_id = p_contact_id and entry.metric_key = 'workout_heart_rate'
        and entry.recorded_at between now() - interval '30 days' and now()
        and entry.value_numeric between 1 and 300
        and ((entry.source = 'member' and entry.metadata->>'wave2_device_source' = 'manual_workout')
          or (entry.source = 'integration' and entry.metadata->>'wave2_device_source' = 'sync'
            and entry.metadata->>'provider_key' in ('apple_health', 'health_connect')))
    ), categorized as (
      select samples.*,
        case when personal_cutoffs is not null then
          1 + (select count(*) from unnest(personal_cutoffs) as cutoff(bpm) where cutoff.bpm <= samples.bpm)
        end as zone
      from samples
    ), counts as (
      select zone, count(*) filter (where source = 'entered') as entered,
        count(*) filter (where source = 'device') as device
      from categorized where zone is not null group by zone
    ), recent as (
      select bpm, recorded_at, source, provider, zone, id
      from categorized order by recorded_at desc, id desc limit 24
    )
    select jsonb_build_object(
      'cutoffs', personal_cutoffs,
      'counts', coalesce((select jsonb_agg(to_jsonb(counts) order by zone) from counts), '[]'::jsonb),
      'readings', coalesce((select jsonb_agg(to_jsonb(recent) - 'id' order by recorded_at desc, id desc) from recent), '[]'::jsonb)
    )
  );
end;
$$;

create function public.get_my_wave2_workout_zones()
returns jsonb language sql stable security definer set search_path = ''
as $$
  select private.wave2_workout_zones_for_contact(private.wave2_my_client_contact());
$$;

create function public.admin_get_wave2_workout_zones(p_contact_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select private.wave2_workout_zones_for_contact(private.wave2_staff_client_contact(p_contact_id));
$$;

revoke all on function private.wave2_workout_zones_for_contact(uuid), public.get_my_wave2_workout_zones(),
  public.set_my_wave2_workout_zones(integer[]), public.save_my_wave2_workout_pulse(numeric, timestamptz),
  public.admin_get_wave2_workout_zones(uuid) from public, anon, authenticated;
grant execute on function public.get_my_wave2_workout_zones(), public.set_my_wave2_workout_zones(integer[]),
  public.save_my_wave2_workout_pulse(numeric, timestamptz), public.admin_get_wave2_workout_zones(uuid) to authenticated;

commit;
