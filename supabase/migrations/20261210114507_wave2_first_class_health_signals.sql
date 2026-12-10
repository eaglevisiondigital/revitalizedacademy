begin;

-- The data and validation vocabulary shared by the member's manual and health-store paths.
create function private.wave2_signal_catalog()
returns table (metric_key text, label text, category text, unit text, low numeric, high numeric, whole boolean, display_order integer)
language sql immutable set search_path = ''
as $$
  values
    ('steps', 'Steps', 'activity', 'steps', 0::numeric, 100000::numeric, true, 20),
    ('active_minutes', 'Active Minutes', 'activity', 'min', 0, 1440, false, 30),
    ('workouts', 'Workouts Completed', 'activity', 'workouts', 0, 50, true, 40),
    ('workout_heart_rate', 'Workout Heart Rate', 'activity', 'bpm', 1, 300, false, 50),
    ('resting_heart_rate', 'Resting Pulse', 'cardiovascular', 'bpm', 1, 300, false, 60),
    ('heart_rate', 'Pulse', 'cardiovascular', 'bpm', 1, 300, false, 70),
    ('heart_rate_variability_sdnn', 'Heart Rate Variability (SDNN)', 'cardiovascular', 'ms', 0, 1000, false, 80),
    ('heart_rate_variability_rmssd', 'Heart Rate Variability (RMSSD)', 'cardiovascular', 'ms', 0, 1000, false, 90),
    ('blood_pressure_systolic', 'Blood Pressure Systolic', 'cardiovascular', 'mmHg', 1, 400, false, 100),
    ('blood_pressure_diastolic', 'Blood Pressure Diastolic', 'cardiovascular', 'mmHg', 1, 400, false, 101),
    ('oxygen_saturation', 'Blood Oxygen', 'recovery', '%', 0, 100, false, 120),
    ('respiratory_rate', 'Respiratory Rate', 'recovery', 'breaths/min', 1, 150, false, 130),
    ('skin_temperature_c', 'Skin Temperature', 'recovery', '°C', 15, 50, false, 140),
    ('skin_temperature_delta_c', 'Skin Temperature Change', 'recovery', '°C', -20, 20, false, 150),
    ('sleep_duration', 'Sleep Duration', 'sleep', 'hours', 0, 24, false, 160),
    ('sleep_awake_minutes', 'Sleep Awake', 'sleep', 'min', 0, 1440, false, 170),
    ('sleep_light_minutes', 'Light Sleep', 'sleep', 'min', 0, 1440, false, 180),
    ('sleep_deep_minutes', 'Deep Sleep', 'sleep', 'min', 0, 1440, false, 190),
    ('sleep_rem_minutes', 'REM Sleep', 'sleep', 'min', 0, 1440, false, 200),
    ('sleep_unclassified_minutes', 'Unclassified Sleep', 'sleep', 'min', 0, 1440, false, 210),
    ('weight', 'Weight', 'body', 'lb', 50, 1000, false, 220),
    ('bmi', 'BMI', 'body', 'kg/m²', 5, 150, false, 230);
$$;

insert into public.progress_metric_catalog
  (metric_key, label, category, unit, minimum_value, maximum_value, member_trackable, display_order)
select metric_key, label, category, unit, low, high, true, display_order from private.wave2_signal_catalog()
on conflict (metric_key) do nothing;

insert into public.health_metric_catalog (metric_key, label, category, unit, display_order)
select metric_key, label, category, unit, display_order from private.wave2_signal_catalog() where metric_key <> 'workouts'
on conflict (metric_key) do nothing;

create function private.wave2_wearable_provider(p_provider_key text)
returns boolean language sql stable set search_path = ''
as $$
  select p_provider_key in ('apple_health', 'health_connect') and exists (
    select 1 from public.health_integration_providers
    where provider_key = p_provider_key and active and connection_mode = 'mobile_bridge'
  );
$$;

create function private.wave2_wearable_has_metric(p_provider_key text, p_metric_key text)
returns boolean language sql immutable set search_path = ''
as $$
  select p_metric_key <> 'workouts'
    and (p_metric_key <> 'heart_rate_variability_sdnn' or p_provider_key = 'apple_health')
    and (p_metric_key <> 'heart_rate_variability_rmssd' or p_provider_key = 'health_connect');
$$;

create or replace function public.save_my_wave2_device_readings(p_source text, p_readings jsonb)
returns integer language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  reader uuid := (select auth.uid());
  client_membership uuid;
begin
  if p_source is null or p_source not in ('manual', 'csv') or jsonb_typeof(p_readings) is distinct from 'array' then
    raise exception 'A supported source and a list of readings are required' using errcode = '22023';
  end if;
  if jsonb_array_length(p_readings) not between 1 and (case when p_source = 'manual' then 24 else 270 end) then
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
    select 1 from jsonb_to_recordset(p_readings) as reading(metric_key text, day date, value numeric)
    left join private.wave2_signal_catalog() as metric using (metric_key)
    where metric.metric_key is null or reading.day not between current_date - 89 and current_date + 1
      or reading.value not between metric.low and metric.high
      or (metric.whole and reading.value <> trunc(reading.value))
      or (p_source = 'csv' and (reading.metric_key not in ('steps', 'sleep_duration', 'active_minutes')
        or (reading.metric_key = 'active_minutes' and reading.value <> trunc(reading.value))))
  ) then
    raise exception 'A reading is outside the supported metric or date range' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_readings) as reading(metric_key text, day date)
    group by reading.metric_key, reading.day having count(*) > 1
  ) then
    raise exception 'There may be only one reading per metric and date' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_readings) as reading(metric_key text, day date, value numeric)
    where reading.metric_key in ('blood_pressure_systolic', 'blood_pressure_diastolic')
    group by reading.day having count(*) <> 2
      or max(reading.value) filter (where metric_key = 'blood_pressure_systolic')
        <= max(reading.value) filter (where metric_key = 'blood_pressure_diastolic')
  ) then
    raise exception 'Enter systolic and diastolic pressure together with systolic greater than diastolic' using errcode = '22023';
  end if;

  select access.membership_id into client_membership from public.client_access access
  where access.user_id = reader and access.contact_id = client_contact and access.status = 'active'
  order by access.updated_at desc, access.membership_id limit 1;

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

  return jsonb_array_length(p_readings);
end;
$$;

create function public.set_my_wave2_wearable_consents(p_provider_key text, p_metric_keys text[])
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  reader uuid := (select auth.uid());
  allowed text[] := coalesce(p_metric_keys, array[]::text[]);
begin
  if private.wave2_wearable_provider(p_provider_key) is not true or cardinality(allowed) > 24
    or array_position(allowed, null) is not null
    or exists (select 1 from unnest(allowed) as choice(key)
      where not exists (select 1 from private.wave2_signal_catalog() as metric
        where metric.metric_key = choice.key and private.wave2_wearable_has_metric(p_provider_key, choice.key)))
    or ('blood_pressure_systolic' = any(allowed)) <> ('blood_pressure_diastolic' = any(allowed))
  then
    raise exception 'Choose supported health-store signals, with both blood-pressure readings together' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(client_contact::text || ':' || p_provider_key, 0));
  insert into public.health_metric_consents as previous
    (user_id, contact_id, provider_key, metric_key, allowed, consented_at, revoked_at)
  select reader, client_contact, p_provider_key, metric_key, metric_key = any(allowed),
    case when metric_key = any(allowed) then now() end,
    case when not metric_key = any(allowed) then now() end
  from private.wave2_signal_catalog()
  where private.wave2_wearable_has_metric(p_provider_key, metric_key)
  on conflict (user_id, provider_key, metric_key) do update
    set contact_id = excluded.contact_id, allowed = excluded.allowed,
      consented_at = case when excluded.allowed and (not previous.allowed or previous.contact_id <> client_contact)
        then now() else coalesce(previous.consented_at, excluded.consented_at) end,
      revoked_at = excluded.revoked_at, updated_at = now();

  if cardinality(allowed) = 0 then
    update public.health_integration_connections set status = 'disconnected', updated_at = now()
    where contact_id = client_contact and provider_key = p_provider_key and user_id = reader;
  end if;
  return coalesce((select array_agg(distinct value order by value) from unnest(allowed) as choice(value)), array[]::text[]);
end;
$$;

create unique index wave2_wearable_source_record
  on public.progress_entries (contact_id, metric_key, (metadata->>'provider_key'), (metadata->>'external_record_id'))
  where source = 'integration' and metadata->>'wave2_device_source' = 'sync';

create function public.sync_my_wave2_wearable_readings(p_provider_key text, p_records jsonb)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
  reader uuid := (select auth.uid());
  client_membership uuid;
  imported integer;
  received integer;
begin
  if private.wave2_wearable_provider(p_provider_key) is not true or jsonb_typeof(p_records) is distinct from 'array' then
    raise exception 'A supported health store and a list of readings are required' using errcode = '22023';
  end if;
  received := jsonb_array_length(p_records);
  if received not between 1 and 1000 or octet_length(p_records::text) > 2000000 then
    raise exception 'Invalid health-store batch size' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_records) as item(record)
    where jsonb_typeof(record) is distinct from 'object'
      or jsonb_typeof(record->'metric_key') is distinct from 'string'
      or jsonb_typeof(record->'external_record_id') is distinct from 'string'
      or jsonb_typeof(record->'value_numeric') is distinct from 'number'
      or jsonb_typeof(record->'unit') is distinct from 'string'
      or jsonb_typeof(record->'observed_at') is distinct from 'string'
      or (record ? 'observed_end_at' and jsonb_typeof(record->'observed_end_at') not in ('string','null'))
      or (record ? 'metadata' and jsonb_typeof(record->'metadata') not in ('object','null'))
  ) then
    raise exception 'A health-store reading is malformed' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(client_contact::text || ':' || p_provider_key, 0));
  if exists (
    select 1 from jsonb_to_recordset(p_records) as reading(metric_key text, external_record_id text,
      value_numeric numeric, unit text, observed_at timestamptz, observed_end_at timestamptz, metadata jsonb)
    left join private.wave2_signal_catalog() as metric using (metric_key)
    where metric.metric_key is null or private.wave2_wearable_has_metric(p_provider_key, reading.metric_key) is not true
      or char_length(btrim(reading.external_record_id)) not between 1 and 200
      or reading.external_record_id <> btrim(reading.external_record_id)
      or reading.value_numeric not between metric.low and metric.high or reading.unit <> metric.unit
      or (metric.whole and reading.value_numeric <> trunc(reading.value_numeric))
      or reading.observed_at not between now() - interval '90 days' and now() + interval '1 day'
      or (reading.observed_end_at is not null and reading.observed_end_at not between reading.observed_at and least(reading.observed_at + interval '2 days', now() + interval '1 day'))
      or (reading.metric_key in ('blood_pressure_systolic', 'blood_pressure_diastolic') and (
        reading.metadata->>'source_kind' is distinct from 'cuff'
        or not coalesce(reading.metadata->>'cuff_vendor' in ('omron','withings','qardio','ihealth','beurer','welch_allyn'), false)))
  ) then
    raise exception 'A reading has an unsupported signal, value, time, unit or blood-pressure source' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_records) as reading(metric_key text, external_record_id text)
    group by reading.metric_key, reading.external_record_id having count(*) > 1
  ) then
    raise exception 'A source record appeared more than once in this batch' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_records) as reading(metric_key text, external_record_id text,
      observed_at timestamptz, value_numeric numeric, metadata jsonb)
    where reading.metric_key in ('blood_pressure_systolic', 'blood_pressure_diastolic')
    group by reading.external_record_id, reading.observed_at
    having count(*) <> 2 or count(distinct reading.metadata->>'cuff_vendor') <> 1
      or max(reading.value_numeric) filter (where metric_key = 'blood_pressure_systolic')
        <= max(reading.value_numeric) filter (where metric_key = 'blood_pressure_diastolic')
  ) then
    raise exception 'A connected-cuff reading needs a paired, ordered systolic and diastolic value' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_to_recordset(p_records) as reading(metric_key text)
    where not exists (
      select 1 from public.health_metric_consents consent
      where consent.user_id = reader and consent.contact_id = client_contact
        and consent.provider_key = p_provider_key and consent.metric_key = reading.metric_key and consent.allowed
    )
  ) then
    raise exception 'Sharing permission is required for each imported signal' using errcode = '42501';
  end if;

  select access.membership_id into client_membership from public.client_access access
  where access.user_id = reader and access.contact_id = client_contact and access.status = 'active'
  order by access.updated_at desc, access.membership_id limit 1;

  insert into public.progress_entries as stored
    (contact_id, membership_id, metric_key, value_numeric, recorded_at, source, created_by, metadata)
  select client_contact, client_membership, reading.metric_key, reading.value_numeric, reading.observed_at,
    'integration', reader, jsonb_strip_nulls(jsonb_build_object(
      'wave2_device_source', 'sync', 'provider_key', p_provider_key, 'external_record_id', reading.external_record_id,
      'observed_end_at', reading.observed_end_at,
      'source_kind', case when reading.metric_key in ('blood_pressure_systolic','blood_pressure_diastolic') then 'cuff' end,
      'cuff_vendor', case when reading.metric_key in ('blood_pressure_systolic','blood_pressure_diastolic') then reading.metadata->>'cuff_vendor' end
    ))
  from jsonb_to_recordset(p_records) as reading(metric_key text, external_record_id text,
    value_numeric numeric, observed_at timestamptz, observed_end_at timestamptz, metadata jsonb)
  order by reading.metric_key, reading.external_record_id
  on conflict (contact_id, metric_key, (metadata->>'provider_key'), (metadata->>'external_record_id'))
    where source = 'integration' and metadata->>'wave2_device_source' = 'sync'
  do update set value_numeric = excluded.value_numeric, recorded_at = excluded.recorded_at, metadata = excluded.metadata
    where (stored.value_numeric, stored.recorded_at, stored.metadata)
      is distinct from (excluded.value_numeric, excluded.recorded_at, excluded.metadata);

  get diagnostics imported = row_count;
  insert into public.health_integration_connections as existing
    (contact_id,membership_id,user_id,provider_key,status,connected_at,last_sync_at,last_successful_sync_at,metadata)
  values (client_contact,client_membership,reader,p_provider_key,'connected',now(),now(),now(),
    jsonb_build_object('connection_mode','mobile_bridge'))
  on conflict (contact_id,provider_key) do update set status = 'connected', user_id = reader,
    membership_id = client_membership, connected_at = coalesce(existing.connected_at, now()),
    last_sync_at = now(), last_successful_sync_at = now(), last_error = null, updated_at = now();

  return jsonb_build_object('imported', imported, 'duplicates', received - imported, 'received', received);
end;
$$;

create function private.wave2_progress_signal_readings(p_contact_id uuid, p_days integer)
returns table (id uuid, metric_key text, label text, value numeric, unit text, recorded_at timestamptz,
  source text, provider text, provider_key text, source_kind text)
language sql stable security definer set search_path = ''
as $$
  with combined as (
    select entry.id, entry.metric_key, metric.label, entry.value_numeric, metric.unit, entry.recorded_at,
      case entry.metadata->>'wave2_device_source' when 'csv' then 'csv' when 'sync' then 'sync' else
        case entry.source when 'member' then 'manual' when 'integration' then 'sync' else 'recorded' end end as source,
      provider.name as provider, provider.provider_key,
      case when entry.source = 'integration' and entry.metadata->>'source_kind' = 'cuff' then 'cuff' end as source_kind
    from public.progress_entries entry
    join private.wave2_signal_catalog() as metric on metric.metric_key = entry.metric_key
    left join public.health_integration_providers provider
      on provider.provider_key = entry.metadata->>'provider_key'
      and provider.provider_key in ('apple_health', 'health_connect')
    where entry.contact_id = p_contact_id and entry.recorded_at >= current_date - (p_days - 1)
      and entry.value_numeric is not null
      and (entry.source <> 'integration' or entry.metric_key not in ('blood_pressure_systolic','blood_pressure_diastolic')
        or (provider.provider_key is not null and entry.metadata->>'source_kind' = 'cuff'))
    union all
    select observation.id, observation.metric_key, coalesce(metric.label, legacy_metric.label),
      observation.value_numeric, coalesce(observation.unit, metric.unit, legacy_metric.unit), observation.observed_at,
      'sync', provider.name, provider.provider_key, null
    from public.health_observations observation
    join public.health_integration_providers provider on provider.provider_key = observation.provider_key
    join public.health_metric_catalog legacy_metric on legacy_metric.metric_key = observation.metric_key
    left join private.wave2_signal_catalog() as metric on metric.metric_key = observation.metric_key
    where observation.contact_id = p_contact_id and observation.observed_at >= current_date - (p_days - 1)
      and observation.value_numeric between 0 and 1000000
      and observation.metric_key in ('steps','sleep_duration','active_minutes','resting_heart_rate','active_energy')
      and not exists (
        select 1 from public.progress_entries projected
        where projected.contact_id = p_contact_id and projected.metadata->>'health_observation_id' = observation.id::text
      )
  ), numbered as (
    select combined.*, row_number() over (partition by combined.metric_key order by combined.recorded_at desc, combined.id desc) as position
    from combined
  )
  select numbered.id, numbered.metric_key, numbered.label, numbered.value_numeric, numbered.unit,
    numbered.recorded_at, numbered.source, numbered.provider, numbered.provider_key, numbered.source_kind
  from numbered where numbered.position <= 120
  order by numbered.recorded_at desc, numbered.id desc;

$$;

create or replace function public.get_my_wave2_device_profile()
returns jsonb language plpgsql stable security definer set search_path = ''
as $$
declare
  client_contact uuid := private.wave2_my_client_contact();
begin
  return jsonb_build_object(
    'readings', coalesce((select jsonb_agg(to_jsonb(reading) order by reading.recorded_at desc, reading.id desc)
      from private.wave2_progress_signal_readings(client_contact,90) reading), '[]'::jsonb),
    'connections', coalesce((
      select jsonb_agg(jsonb_build_object('provider_key', connection.provider_key,
        'last_successful_sync_at', connection.last_successful_sync_at,
        'status', connection.status) order by connection.provider_key)
      from public.health_integration_connections connection
      where connection.contact_id = client_contact and connection.user_id = (select auth.uid())
        and connection.provider_key in ('apple_health','health_connect')
    ), '[]'::jsonb),
    'consents', coalesce((
      select jsonb_object_agg(provider_key, keys) from (
        select consent.provider_key, array_agg(consent.metric_key order by consent.metric_key) as keys
        from public.health_metric_consents consent
        where consent.contact_id = client_contact and consent.user_id = (select auth.uid())
          and consent.provider_key in ('apple_health','health_connect') and consent.allowed
          and private.wave2_wearable_has_metric(consent.provider_key, consent.metric_key)
        group by consent.provider_key
      ) selections
    ), '{}'::jsonb)
  );
end;
$$;

create function public.admin_get_wave2_progress_signals(p_contact_id uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(to_jsonb(reading) order by reading.recorded_at desc, reading.id desc), '[]'::jsonb)
  from private.wave2_progress_signal_readings(private.wave2_staff_client_contact(p_contact_id),30) reading;
$$;

revoke all on function private.wave2_signal_catalog(), private.wave2_wearable_provider(text),
  private.wave2_wearable_has_metric(text,text), private.wave2_progress_signal_readings(uuid,integer),
  public.set_my_wave2_wearable_consents(text,text[]), public.sync_my_wave2_wearable_readings(text,jsonb),
  public.admin_get_wave2_progress_signals(uuid) from public, anon, authenticated;
grant execute on function public.set_my_wave2_wearable_consents(text,text[]),
  public.sync_my_wave2_wearable_readings(text,jsonb), public.admin_get_wave2_progress_signals(uuid) to authenticated;

commit;
