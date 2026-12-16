begin;

-- Preserve existing grant and policy checks. An explicit permission override
-- alone must not authorize a module write after staff access is deactivated.
create policy learning_modules_active_author_insert
  on public.learning_modules as restrictive for insert to authenticated
  with check ((select private.can_author_durable_content()));

create policy learning_modules_active_author_update
  on public.learning_modules as restrictive for update to authenticated
  using ((select private.can_author_durable_content()))
  with check ((select private.can_author_durable_content()));

commit;
