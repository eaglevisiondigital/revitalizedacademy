begin;

-- A coach needs published templates to schedule a new workout. For members,
-- require the same active plan and assignment the player uses. The existing
-- exercise link policy already checks for a visible published template.
create policy assigned_workouts_only on public.workout_templates
as restrictive for select to authenticated
using (
  (select private.can_author_durable_content())
  or (status = 'published' and (
    (select private.active_staff_session()
      and private.staff_has_permission(auth.uid(), 'coaching.manage')
      and private.staff_has_permission(auth.uid(), 'coaching.view')
      and private.staff_has_permission(auth.uid(), 'health.private.view'))
    or id in (
      select a.workout_id
      from public.client_workout_assignments a
      join public.client_fitness_plans p on p.id = a.fitness_plan_id and p.contact_id = a.contact_id
      where ((select private.active_staff_session())
             and private.staff_can_access_contact((select auth.uid()), a.contact_id))
         or (p.status = 'active' and a.status <> 'cancelled' and a.contact_id in (
           select c.contact_id
           from public.client_access c
           join public.membership_entitlements e on e.membership_id = c.membership_id
           where c.user_id = (select auth.uid()) and c.status = 'active' and not c.needs_onboarding_claim
             and e.status = 'active' and e.entitlement_key in ('fitness_plans', 'tracking')
         ))
    )
  ))
);

-- A program can include workouts the coach did not assign to this member.
-- Scope schedule notes to the corresponding plan, even for a reused template.
create policy assigned_program_workouts_only on public.fitness_program_workouts
as restrictive for select to authenticated
using (
  (select private.can_author_durable_content())
  or (workout_id in (select w.id from public.workout_templates w) and exists (
    select 1
    from public.client_workout_assignments a
    join public.client_fitness_plans p on p.id = a.fitness_plan_id and p.contact_id = a.contact_id
    where p.program_id = fitness_program_workouts.program_id
      and a.workout_id = fitness_program_workouts.workout_id
      and p.status = 'active' and a.status <> 'cancelled'
  ))
);

-- Members can record a completion. They cannot change the template an
-- assignment grants access to, move it to another plan or revive a cancellation.
create function private.guard_assigned_workout() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' and private.active_staff_session() is not true
    and ((old.workout_id, old.contact_id, old.fitness_plan_id)
          is distinct from (new.workout_id, new.contact_id, new.fitness_plan_id)
         or (old.status = 'cancelled' and new.status <> old.status)) then
    raise insufficient_privilege;
  end if;
  return new;
end;
$$;
revoke all on function private.guard_assigned_workout() from public, anon, authenticated, service_role;
create trigger guard_assigned_workout before update on public.client_workout_assignments
for each row execute function private.guard_assigned_workout();

commit;
