begin;

lock table public.scheduling_purposes in share row exclusive mode;

update public.scheduling_purposes p
set duration_minutes = 20, updated_at = clock_timestamp()
from private.scheduling_meet_and_greet_seed_rollback saved
where p.id = saved.purpose_id and p.purpose_key = 'meet_and_greet' and p.duration_minutes = 15
  and not exists (
    select 1 from public.scheduling_config_audit a
    where a.configuration = 'scheduling_purposes' and a.record_id = p.id and a.operation = 'UPDATE'
      and a.occurred_at > saved.migration_audit_time
      and a.previous_value->>'duration_minutes' is distinct from a.new_value->>'duration_minutes'
  );

drop table private.scheduling_meet_and_greet_seed_rollback;

commit;
