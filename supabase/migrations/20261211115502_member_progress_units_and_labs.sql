begin;

insert into public.progress_metric_catalog
  (metric_key, label, category, unit, minimum_value, member_trackable, display_order)
values ('vo2_max', 'VO2 Max', 'cardiovascular', 'mL/kg/min', 0.01, true, 115)
on conflict (metric_key) do nothing;

create table private.member_lab_results (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id) on delete cascade,
  membership_id uuid not null references public.client_memberships(id) on delete cascade,
  test_name text not null check (length(btrim(test_name)) between 1 and 120),
  result text not null check (length(btrim(result)) between 1 and 120),
  unit text check (length(unit) <= 40),
  collected_on date not null,
  recorded_at timestamptz not null default now()
);
alter table private.member_lab_results enable row level security;
revoke all on private.member_lab_results from public, anon, authenticated;
create index member_lab_results_owner_idx
  on private.member_lab_results(contact_id, membership_id, collected_on desc, recorded_at desc);

create function public.record_my_progress_weight(p_value numeric, p_unit text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  scope record;
  entry_id uuid;
begin
  if p_unit is null or p_unit not in ('lb','kg') or p_value is null or not (p_value > 0 and p_value < 'Infinity'::numeric) then
    raise exception 'Enter a positive weight and choose lb or kg' using errcode = '22023';
  end if;
  select * into scope from private.member_intake_subject();
  if not found then raise exception 'Active member access is required' using errcode = '42501'; end if;
  if not exists (select 1 from public.progress_metric_catalog where metric_key='weight' and unit='lb' and active and member_trackable) then
    raise exception 'Weight tracking is unavailable' using errcode = '55000';
  end if;
  insert into public.progress_entries(contact_id, membership_id, metric_key, value_numeric, source, created_by, metadata)
  values (scope.contact_id, scope.membership_id, 'weight',
    case when p_unit='kg' then p_value / 0.45359237 else p_value end,
    'member', auth.uid(), jsonb_build_object('entered_unit',p_unit,'entered_value',p_value))
  returning id into entry_id;
  return entry_id;
end;
$$;

create function public.confirm_my_progress_weight_unit(p_entry_id uuid, p_unit text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  entry_id uuid;
begin
  if p_unit is null or p_unit not in ('lb','kg') then
    raise exception 'Choose the unit originally entered' using errcode = '22023';
  end if;
  -- One confirmation per legacy manual entry. Keep its raw numeric input and its previous catalog label.
  update public.progress_entries entry
  set value_numeric = case when p_unit='kg' then entry.value_numeric / 0.45359237 else entry.value_numeric end,
      metadata = entry.metadata || jsonb_build_object('entered_unit',p_unit,'entered_value',entry.value_numeric,
        'legacy_weight_confirmation',jsonb_build_object('previous_value',entry.value_numeric,
          'previous_catalog_unit','lb','confirmed_at',now(),'confirmed_by',auth.uid()))
  from private.member_intake_subject() scope
  where entry.id=p_entry_id and entry.contact_id=scope.contact_id
    and (entry.membership_id=scope.membership_id or entry.membership_id is null)
    and entry.created_by=auth.uid() and entry.metric_key='weight' and entry.source='member'
    and not (entry.metadata ? 'entered_unit' or entry.metadata ? 'health_observation_id')
    and entry.value_numeric>0 and entry.value_numeric<'Infinity'::numeric
    and exists (select 1 from public.progress_metric_catalog where metric_key='weight' and unit='lb')
  returning entry.id into entry_id;
  if entry_id is null then raise exception 'This weight is unavailable for confirmation' using errcode = '42501'; end if;
  return entry_id;
end;
$$;

create function public.get_my_progress_weights(p_end_date date, p_time_zone text)
returns table(id uuid, date date, value numeric, unit text, can_confirm boolean, in_trend boolean)
language sql stable security definer set search_path = ''
as $$
  with scope as (select * from private.member_intake_subject()),
  readings as (
    select entry.id, entry.recorded_at,
      case when entry.metadata->>'entered_unit' in ('lb','kg')
        and jsonb_typeof(entry.metadata->'entered_value')='number'
        then (entry.metadata->>'entered_value')::numeric else entry.value_numeric end value,
      coalesce(entry.metadata->>'entered_unit', metric.unit) unit,
      coalesce(entry.source='member' and entry.created_by=auth.uid() and metric.unit='lb'
        and not (entry.metadata ? 'entered_unit' or entry.metadata ? 'health_observation_id'), false) can_confirm,
      entry.metadata ? 'legacy_weight_confirmation' as confirmed_legacy
    from scope join public.progress_entries entry on entry.contact_id=scope.contact_id
      and (entry.membership_id=scope.membership_id or entry.membership_id is null)
    join public.progress_metric_catalog metric on metric.metric_key=entry.metric_key
    where entry.metric_key='weight' and not exists (
      select 1 from public.health_observations observation
      where observation.contact_id=scope.contact_id and observation.metric_key='weight'
        and observation.id::text=entry.metadata->>'health_observation_id'
        and (observation.membership_id=scope.membership_id or observation.membership_id is null)
    )
    union all
    select observation.id, observation.observed_at, observation.value_numeric, observation.unit, false, false
    from scope join public.health_observations observation on observation.contact_id=scope.contact_id
      and (observation.membership_id=scope.membership_id or observation.membership_id is null)
    where observation.metric_key='weight'
  )
  select readings.id, (recorded_at at time zone p_time_zone)::date, readings.value, readings.unit, readings.can_confirm,
    recorded_at >= ((p_end_date-29)::timestamp at time zone p_time_zone)
  from readings
  where recorded_at < ((p_end_date+1)::timestamp at time zone p_time_zone)
    and (recorded_at >= ((p_end_date-29)::timestamp at time zone p_time_zone) or readings.can_confirm or readings.confirmed_legacy)
    and readings.value > 0 and readings.value < 'Infinity'::numeric
  order by recorded_at, readings.id;
$$;

create function public.get_my_progress_labs()
returns table(id uuid, test_name text, result text, unit text, collected_on date)
language sql stable security definer set search_path = ''
as $$
  select lab.id,lab.test_name,lab.result,lab.unit,lab.collected_on
  from private.member_intake_subject() scope
  join private.member_lab_results lab using (contact_id,membership_id)
  order by lab.collected_on desc,lab.recorded_at desc,lab.id
  limit 100;
$$;

create function public.record_my_progress_lab(p_test_name text,p_result text,p_unit text,p_collected_on date)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  scope record;
  lab_id uuid;
begin
  if p_collected_on is null or not isfinite(p_collected_on) or p_collected_on > current_date + 1
    or p_test_name is null or length(btrim(p_test_name)) not between 1 and 120
    or p_result is null or length(btrim(p_result)) not between 1 and 120
    or length(p_unit)>40 then
    raise exception 'Enter a test name, result and collection date' using errcode = '22023';
  end if;
  select * into scope from private.member_intake_subject();
  if not found then raise exception 'Active member access is required' using errcode = '42501'; end if;
  insert into private.member_lab_results(contact_id,membership_id,test_name,result,unit,collected_on)
  values(scope.contact_id,scope.membership_id,btrim(p_test_name),btrim(p_result),nullif(btrim(p_unit),''),p_collected_on)
  returning id into lab_id;
  return lab_id;
end;
$$;

revoke all on function public.record_my_progress_weight(numeric,text), public.confirm_my_progress_weight_unit(uuid,text),
  public.get_my_progress_weights(date,text), public.get_my_progress_labs(),
  public.record_my_progress_lab(text,text,text,date) from public, anon;
grant execute on function public.record_my_progress_weight(numeric,text), public.confirm_my_progress_weight_unit(uuid,text),
  public.get_my_progress_weights(date,text), public.get_my_progress_labs(),
  public.record_my_progress_lab(text,text,text,date) to authenticated;

commit;
