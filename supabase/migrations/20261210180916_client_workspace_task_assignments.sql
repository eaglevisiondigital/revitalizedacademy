begin;

create policy client_assignments_scoped_staff_insert
on public.client_assignments as restrictive for insert to authenticated
with check (
  assigned_by = (select auth.uid())
  and private.active_staff_session()
  and private.staff_action_allowed((select auth.uid()), 'coaching.manage', contact_id)
  and private.habit_membership_matches(contact_id, membership_id)
);

create function public.get_my_client_workspace_tasks()
returns table (id uuid, title text, instructions text, assignment_type text, due_at timestamptz, status text)
language sql stable security definer set search_path = ''
as $$
  select assignment.id, assignment.title, assignment.instructions,
    assignment.assignment_type, assignment.due_at, assignment.status
  from public.client_assignments assignment
  where assignment.status in ('assigned', 'in_progress')
    and private.client_migration_access(assignment.contact_id)
    and (assignment.membership_id is null or exists (
      select 1 from public.client_access access
      join public.client_memberships membership on membership.id = access.membership_id
        and membership.status = 'active' and membership.primary_contact_id = access.contact_id
      where access.user_id = (select auth.uid()) and access.status = 'active'
        and not access.needs_onboarding_claim and access.contact_id = assignment.contact_id
        and access.membership_id = assignment.membership_id
    ))
  order by assignment.due_at nulls last, assignment.created_at desc, assignment.id;
$$;

revoke all on function public.get_my_client_workspace_tasks() from public, anon;
grant execute on function public.get_my_client_workspace_tasks() to authenticated;

commit;
