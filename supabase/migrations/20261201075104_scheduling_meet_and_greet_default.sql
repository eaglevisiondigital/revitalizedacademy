begin;

-- Retain exactly the default this migration adjusted for a reversible release.
create table private.scheduling_meet_and_greet_seed_rollback (
  purpose_id uuid primary key,
  migration_audit_time timestamptz
);
revoke all on private.scheduling_meet_and_greet_seed_rollback from public,anon,authenticated;

lock table public.scheduling_purposes in share row exclusive mode;

with adjusted as (
  update public.scheduling_purposes p
  set duration_minutes = 15, updated_at = clock_timestamp()
  where p.purpose_key = 'meet_and_greet' and p.duration_minutes = 20
    and exists (
      select 1 from public.scheduling_config_audit a
      where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'INSERT'
        and a.actor_user_id is null
        and a.new_value->>'purpose_key' = 'meet_and_greet'
        and a.new_value->>'duration_minutes' = '20'
    )
    and not exists (
      select 1 from public.scheduling_config_audit a
      where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'UPDATE'
        and a.actor_user_id is not null
        and a.previous_value->>'duration_minutes' is distinct from a.new_value->>'duration_minutes'
    )
  returning p.id
)
insert into private.scheduling_meet_and_greet_seed_rollback (purpose_id)
select id from adjusted;

update private.scheduling_meet_and_greet_seed_rollback saved
set migration_audit_time = (
  select max(a.occurred_at)
  from public.scheduling_config_audit a
  where a.configuration = 'scheduling_purposes' and a.record_id = saved.purpose_id
    and a.operation = 'UPDATE'
    and a.previous_value->>'duration_minutes' = '20' and a.new_value->>'duration_minutes' = '15'
);

alter table private.scheduling_meet_and_greet_seed_rollback
  alter column migration_audit_time set not null;

commit;
