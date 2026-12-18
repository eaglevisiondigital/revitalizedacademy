-- Read the nine dashboard items only. No new access to the private tables or bucket.
create function private.coach_member_profile(target uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  mid uuid;
  member_id uuid;
  profile jsonb;
  answers jsonb;
  measures jsonb;
  progress jsonb;
  vitals jsonb;
  checkpoint jsonb;
  device jsonb;
  reported_age int;
  photos jsonb;
  goals jsonb;
begin
  -- Includes active session, contact and coaching scope, active coach assignment
  -- (or owner/admin) and private health permission.
  if target is null or auth.uid() is null or private.habit_staff_access(target,false,true) is not true then
    raise insufficient_privilege;
  end if;
  select a.membership_id,a.user_id into mid,member_id
  from public.client_access a join public.client_memberships m on m.id=a.membership_id
  where a.contact_id=target and a.status='active' and not a.needs_onboarding_claim and m.status='active';
  if member_id is null or member_id=auth.uid() then raise insufficient_privilege; end if;

  -- Keep the separate verified self-assessment guard. Some installations
  -- restrict the profile editor to a subset of active clients.
  begin
    profile := private.review_member_profile('read',target,'{}');
    answers := (profile->'answers') || (profile->'carried');
  exception when insufficient_privilege then
    profile := null;
    answers := null;
  end;

  -- Standalone MK4 installations store height and weight in the profile.
  if to_regprocedure('public.member_intake_state()') is not null then
    measures := private.member_intake_body_measurements(target,mid);
    vitals := private.member_intake_vitals_snapshot(target,mid);
    select a.age_years into reported_age from private.member_intake_reported_ages a where a.contact_id=target;
    select jsonb_build_object('ownership',d.ownership,'type',d.device_type,'name',d.device_name)
      into device from private.member_device_connection_profiles d
      where d.contact_id=target and d.membership_id=mid;
    select jsonb_object_agg(c.item,c.status) into checkpoint from private.member_intake_checkpoints c
      where c.contact_id=target and c.membership_id=mid;
  end if;

  -- Older dashboard versions only persisted these readings in Progress.
  if measures is null then
    select jsonb_object_agg(metric_key,reading) into progress from (
      select distinct on (e.metric_key) e.metric_key, concat_ws(' ',e.value_numeric,m.unit) as reading
      from public.progress_entries e join public.progress_metric_catalog m using (metric_key)
      where e.contact_id=target and e.membership_id=mid and e.metric_key in ('height','weight')
        and e.value_numeric is not null
      order by e.metric_key,e.recorded_at desc,e.id
    ) latest;
  end if;

  select jsonb_agg(jsonb_build_object('title',g.title,'description',g.description,'status',g.status)
    order by g.created_at desc,g.id) into goals from public.client_goals g
    where g.contact_id=target and g.membership_id=mid and g.scope='individual' and g.status in ('active','completed');

  select jsonb_object_agg(phase,path) into photos from (
    select distinct on (s.label)
      case s.label when 'Intake - Before' then 'progress_before' else 'progress_after' end as phase,
      p.storage_path as path
    from public.progress_photo_sets s join public.progress_photos p
      on s.id=p.set_id and s.contact_id=p.contact_id and s.membership_id=p.membership_id and s.created_by=p.created_by
    join storage.objects o on o.bucket_id='progress-photos' and o.name=p.storage_path
      and o.metadata->>'mimetype'=p.mime_type and o.metadata->>'size'=p.file_size_bytes::text
    where s.contact_id=target and s.membership_id=mid and s.label in ('Intake - Before','Intake - After')
      and p.angle='other' and split_part(p.storage_path,'/',1)=target::text
    order by s.label,p.created_at desc,p.id
  ) latest;

  return jsonb_build_object(
    'age',coalesce(reported_age::text,answers->>'lead5'),
    'height',coalesce((measures->>'height_cm')||' cm',answers->>'height',progress->>'height'),
    'weight',coalesce((measures->>'weight_kg')||' kg',answers->>'weight',progress->>'weight'),
    'blood_pressure',vitals->'blood_pressure','resting_pulse',vitals->'resting_pulse',
    'wearable',device,'photos',photos,'goals',goals,'items',checkpoint,
    'priorities',answers->>'discovery10','goal_90',profile#>>'{roadmap,ninety_day_goal,0}');
end $$;

create function public.coach_member_profile(target uuid)
returns jsonb language sql security invoker set search_path = '' as $$
  select private.coach_member_profile(target)
$$;
revoke all on function private.coach_member_profile(uuid),public.coach_member_profile(uuid) from public,anon;
grant execute on function private.coach_member_profile(uuid),public.coach_member_profile(uuid) to authenticated;
