-- TEST ferlxtisjxdvkjkgkqiy only. The two existing #338 synthetic actors
-- have no paid activation. No other member or staff policy is changed.
begin;
create or replace function private.challenge_member_access(cid uuid)
returns boolean language sql stable set search_path='' as $$
  select private.habit_member_access(cid) or cid=private.justyn_test_migrated_contact();
$$;
revoke all on function private.challenge_member_access(uuid) from public,anon,authenticated,service_role;
commit;
