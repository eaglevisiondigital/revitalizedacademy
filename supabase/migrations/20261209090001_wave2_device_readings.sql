begin;

insert into public.progress_metric_catalog
  (metric_key, label, category, unit, minimum_value, maximum_value, member_trackable, display_order)
values
  ('steps', 'Steps', 'activity', 'steps', 0, 100000, true, 20),
  ('sleep_duration', 'Sleep Duration', 'sleep', 'hours', 0, 24, true, 40),
  ('active_minutes', 'Active Minutes', 'activity', 'min', 0, 1440, true, 50)
on conflict (metric_key) do nothing;

-- Each self-entered daily reading can be corrected or retried without duplication.
create unique index wave2_device_daily_reading
  on public.progress_entries (contact_id, metric_key, recorded_at, (metadata->>'wave2_device_source'))
  where source = 'member' and metadata->>'wave2_device_source' in ('manual', 'csv');

create function public.save_my_wave2_device_readings(p_source text, p_readings jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  reader uuid := (select auth.uid());
  client_membership uuid;
  saved integer;
begin
  if p_source is null or p_source not in ('manual', 'csv')
    or jsonb_typeof(p_readings) is distinct from 'array'
  then
    raise exception 'A supported source and a list of readings are required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_readings) not between 1 and (case when p_source = 'manual' then 3 else 270 end)
  then
    raise exception 'Invalid number of readings' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_readings) as item(reading)
    where jsonb_typeof(reading) is distinct from 'object'
      or jsonb_typeof(reading->'metric_key') is distinct from 'string'
      or jsonb_typeof(reading->'day') is distinct from 'string'
      or reading->>'day' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
      or jsonb_typeof(reading->'value') is distinct from 'number'
  ) then
    raise exception 'A metric, a date and a numeric value are required for every reading' using errcode = '22023';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_readings) as reading(metric_key text, day date, value numeric)
    left join public.progress_metric_catalog metric on metric.metric_key = reading.metric_key and metric.active
    where metric.metric_key is null
      or reading.day not between current_date - 89 and current_date + 1
      or not case reading.metric_key
        when 'steps' then reading.value between 0 and 100000 and reading.value = trunc(reading.value)
        when 'sleep_duration' then reading.value between 0 and 24
        when 'active_minutes' then reading.value between 0 and 1440 and reading.value = trunc(reading.value)
        else false
      end
  ) then
    raise exception 'A reading is outside the supported metric or date range' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_readings) as reading(metric_key text, day date)
    group by reading.metric_key, reading.day having count(*) > 1
  ) then
    raise exception 'There may be only one reading per metric and date' using errcode = '22023';
  end if;

  select access.membership_id into client_membership
  from public.client_access access
  where access.user_id = reader and access.contact_id = client_contact and access.status = 'active'
  order by access.updated_at desc, access.membership_id
  limit 1;

  insert into public.progress_entries as stored
    (contact_id, membership_id, metric_key, value_numeric, recorded_at, source, created_by, metadata)
  select client_contact, client_membership, reading.metric_key, reading.value,
    (reading.day + time '12:00') at time zone 'UTC', 'member', reader,
    jsonb_build_object('wave2_device_source', p_source)
  from jsonb_to_recordset(p_readings) as reading(metric_key text, day date, value numeric)
  order by reading.day, reading.metric_key
  on conflict (contact_id, metric_key, recorded_at, (metadata->>'wave2_device_source'))
    where source = 'member' and metadata->>'wave2_device_source' in ('manual', 'csv')
  do update set value_numeric = excluded.value_numeric, membership_id = excluded.membership_id
    where (stored.value_numeric, stored.membership_id) is distinct from (excluded.value_numeric, excluded.membership_id);

  saved := jsonb_array_length(p_readings);
  return saved;
end;
$$;

create function public.get_my_wave2_device_profile()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  result jsonb;
begin
  with observations as materialized (
    select observation.id, observation.metric_key, observation.value_numeric as value,
      coalesce(observation.unit, metric.unit) as unit, observation.observed_at as recorded_at,
      'sync' as source, provider.name as provider
    from public.health_observations observation
    join public.health_integration_providers provider on provider.provider_key = observation.provider_key
    left join public.health_metric_catalog metric on metric.metric_key = observation.metric_key
    where observation.contact_id = client_contact
      and observation.metric_key in ('steps', 'sleep_duration', 'active_minutes', 'resting_heart_rate', 'active_energy')
      and observation.observed_at >= (current_date - 89)
      and observation.value_numeric between 0 and 1000000
    order by observation.observed_at desc, observation.id desc
    limit 250
  ), history as (
    select * from observations
    union all
    select entry.id, entry.metric_key, entry.value_numeric, metric.unit, entry.recorded_at,
      case when entry.metadata->>'wave2_device_source' = 'csv' then 'csv'
        when entry.source = 'member' then 'manual' else 'recorded' end,
      null::text
    from public.progress_entries entry
    join public.progress_metric_catalog metric on metric.metric_key = entry.metric_key
    where entry.contact_id = client_contact
      and entry.metric_key in ('steps', 'sleep_duration', 'active_minutes', 'resting_heart_rate', 'active_energy')
      and entry.recorded_at >= (current_date - 89)
      and entry.value_numeric between 0 and 1000000
      and not exists (select 1 from observations where observations.id::text = entry.metadata->>'health_observation_id')
    order by recorded_at desc, id desc
    limit 750
  )
  select jsonb_build_object(
    'readings', coalesce((select jsonb_agg(to_jsonb(history) order by recorded_at desc, id desc) from history), '[]'::jsonb),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object('provider_key', connection.provider_key,
        'last_successful_sync_at', connection.last_successful_sync_at,
        'status', connection.status) order by connection.provider_key)
      from public.health_integration_connections connection
      where connection.contact_id = client_contact and connection.user_id = (select auth.uid())
    ), '[]'::jsonb)
  ) into result;
  return result;
end;
$$;

revoke all on function public.save_my_wave2_device_readings(text, jsonb), public.get_my_wave2_device_profile()
  from public, anon, authenticated;
grant execute on function public.save_my_wave2_device_readings(text, jsonb), public.get_my_wave2_device_profile()
  to authenticated;

commit;
