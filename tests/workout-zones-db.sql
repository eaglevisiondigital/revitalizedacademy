\set ON_ERROR_STOP on
begin;

insert into public.program_catalog(program_code, name, program_type)
values ('holistic-foundations', 'Holistic Foundations', 'membership') on conflict do nothing;

insert into public.health_integration_providers (provider_key, name, provider_type, connection_mode, supported_metrics)
values ('apple_health', 'Apple Health', 'device_platform', 'mobile_bridge', '["workout_heart_rate"]') on conflict do nothing;

select gen_random_uuid() as member_id, gen_random_uuid() as other_id \gset
insert into auth.users (id, email, email_confirmed_at)
values (:'member_id', :'member_id' || '@example.invalid', now()),
  (:'other_id', :'other_id' || '@example.invalid', now());

with new_memberships as (
  insert into public.client_memberships(primary_contact_id, program_code, status)
  select contact_id, 'holistic-foundations', 'active'
  from public.profiles where user_id in (:'member_id', :'other_id')
  returning id, primary_contact_id
)
insert into public.client_access (contact_id, membership_id, user_id, status, needs_onboarding_claim)
select profile.contact_id, membership.id, profile.user_id, 'active', false
from public.profiles profile join new_memberships membership on membership.primary_contact_id = profile.contact_id
where profile.user_id in (:'member_id', :'other_id')
on conflict (contact_id) do update set membership_id = excluded.membership_id, user_id = excluded.user_id,
  status = 'active', needs_onboarding_claim = false;

insert into public.contact_tags(contact_id, tag)
select contact_id, 'client' from public.profiles where user_id in (:'member_id', :'other_id');

set local role authenticated;
select set_config('request.jwt.claim.sub', :'member_id', true);

do $$
declare
  snapshot jsonb;
  point_in_time timestamptz := now() - interval '10 minutes';
begin
  snapshot := public.get_my_wave2_workout_zones();
  assert snapshot->'cutoffs' = 'null'::jsonb and snapshot->'readings' = '[]'::jsonb;

  perform public.save_my_wave2_workout_pulse(119, point_in_time);
  perform public.save_my_wave2_workout_pulse(120, point_in_time);
  perform public.save_my_wave2_workout_pulse(120, point_in_time);
  perform public.save_my_wave2_device_readings('manual', jsonb_build_array(
    jsonb_build_object('metric_key', 'workout_heart_rate', 'day', current_date - 1, 'value', 166)
  ));
  perform public.set_my_wave2_wearable_consents('apple_health', array['workout_heart_rate']);
  perform public.sync_my_wave2_wearable_readings('apple_health', jsonb_build_array(jsonb_build_object(
    'metric_key', 'workout_heart_rate', 'external_record_id', gen_random_uuid(), 'value_numeric', 120,
    'unit', 'bpm', 'observed_at', point_in_time + interval '1 minute'
  )));

  snapshot := public.get_my_wave2_workout_zones();
  assert snapshot->'cutoffs' = 'null'::jsonb and snapshot->'counts' = '[]'::jsonb;
  assert jsonb_array_length(snapshot->'readings') = 2;
  assert snapshot->'readings'->0->>'source' = 'device' and snapshot->'readings'->1->>'source' = 'entered';
  assert snapshot->'readings'->1->>'bpm' = '120', 'A correction and retry must keep one entered reading';
  assert (select count(*) = 3 from jsonb_array_elements(public.get_my_wave2_device_profile()->'readings') item
    where item->>'metric_key' = 'workout_heart_rate'), 'Preserve earlier daily averages in normal Progress history';

  perform public.set_my_wave2_workout_zones(array[100, 120, 140, 160]);
  snapshot := public.get_my_wave2_workout_zones();
  assert snapshot->'counts' = '[{"zone":3,"entered":1,"device":1}]'::jsonb, 'Same bpm and cutoff must classify both sources identically';
  assert snapshot->'readings'->0->>'zone' = snapshot->'readings'->1->>'zone';

  begin
    perform public.set_my_wave2_workout_zones(array[100, null, 140, 160]);
    raise exception 'Missing cutoff was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.set_my_wave2_workout_zones(array[100, 120, 120, 160]);
    raise exception 'Duplicate cutoff was accepted';
  exception when check_violation then null;
  end;
  begin
    perform public.save_my_wave2_workout_pulse(0, point_in_time);
    raise exception 'Out-of-range pulse was accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform public.save_my_wave2_workout_pulse(120, now() + interval '1 minute');
    raise exception 'Future pulse was accepted';
  exception when sqlstate '22023' then null;
  end;
  begin
    perform * from private.wave2_workout_zone_preferences;
    raise exception 'Authenticated role read private preferences directly';
  exception when insufficient_privilege then null;
  end;

  perform public.set_my_wave2_workout_zones(null);
  snapshot := public.get_my_wave2_workout_zones();
  assert snapshot->'cutoffs' = 'null'::jsonb and jsonb_array_length(snapshot->'readings') = 2;
end;
$$;

select set_config('request.jwt.claim.sub', :'other_id', true);
do $$
begin
  assert public.get_my_wave2_workout_zones()->'readings' = '[]'::jsonb, 'Another member must not see samples';
  assert public.get_my_wave2_workout_zones()->'cutoffs' = 'null'::jsonb, 'Another member must not see preferences';
end;
$$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  begin
    perform public.get_my_wave2_workout_zones();
    raise exception 'Anonymous role could read workout zones';
  exception when insufficient_privilege then null;
  end;
end;
$$;

rollback;
