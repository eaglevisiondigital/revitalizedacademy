-- The invoker view uses the member's read permission on the RLS-protected table.
grant select on table public.family_change_requests to authenticated;
