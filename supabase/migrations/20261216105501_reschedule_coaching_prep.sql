-- The existing AFTER trigger runs for scheduled_start updates as well as
-- bookings. A change of five minutes or more used to create another task.
begin;

create or replace function private.create_coaching_session_prep_task()
returns trigger language plpgsql security definer set search_path = pg_catalog as $$
declare
  v_due timestamptz;
  v_priority text;
  v_title constant text := 'Prepare for coaching session';
  v_instructions constant text := 'Review the client’s latest goals, habits, progress entries, weekly check-in, open assignments and prior coaching notes before the session.';
begin
  if new.status <> 'scheduled' or new.scheduled_start is null then
    return new;
  end if;
  v_due := greatest(now(), new.scheduled_start - interval '24 hours');
  v_priority := case when new.scheduled_start <= now() + interval '24 hours' then 'high' else 'normal' end;

  if tg_op = 'UPDATE' and old.status = 'scheduled' and old.scheduled_start is not null
    and old.contact_id = new.contact_id and old.coach_user_id = new.coach_user_id then
    -- System prep and session have the same transaction timestamp. Legacy
    -- tasks have no session FK. Never guess between batch-created siblings,
    -- move a manual task, reopen completed work or insert another on retry.
    if old.scheduled_start is distinct from new.scheduled_start and not exists (
      select from public.coaching_sessions s where s.contact_id = old.contact_id
        and s.coach_user_id = old.coach_user_id and s.id <> old.id and s.created_at = old.created_at
    ) then
      with matching as (
        select t.id from public.follow_up_tasks t
        where t.contact_id = old.contact_id and t.assigned_to = old.coach_user_id
          and t.created_at = old.created_at and t.created_by is null
          and t.title = v_title and t.instructions = v_instructions and t.task_type = 'coaching'
          and t.journey_id is null and t.journey_step_id is null and t.journey_action_id is null
        for update
      )
      update public.follow_up_tasks t set due_at = v_due, priority = v_priority
      from matching where t.id = matching.id and t.status = 'open'
        and (select count(*) from matching) = 1;
    end if;
    return new;
  end if;

  -- Preserve the existing booking, reopening and reassignment rules.
  insert into public.follow_up_tasks(contact_id, assigned_to, title, due_at, status, priority, task_type, instructions)
  select new.contact_id, new.coach_user_id, v_title, v_due, 'open', v_priority, 'coaching', v_instructions
  where not exists (
    select 1 from public.follow_up_tasks t
    where t.contact_id = new.contact_id and t.title = v_title and t.status = 'open'
      and t.assigned_to = new.coach_user_id
      and abs(extract(epoch from (coalesce(t.due_at,v_due)-v_due))) < 300
  );
  return new;
end;
$$;
revoke all on function private.create_coaching_session_prep_task() from public, anon, authenticated, service_role;
commit;
