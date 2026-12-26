-- TEST only. Execute boundary, facts, fixture and access in that order in
-- a single transaction with the independently verified project reference.
do $$
begin
  if current_setting('revenue26.target',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or (current_setting('app.settings.supabase_url',true) is not null and
        rtrim(current_setting('app.settings.supabase_url',true),'/') <> 'https://nqijwrtgnivvkocwqkmh.supabase.co')
    or not exists(select from recovery26.config where project_ref='nqijwrtgnivvkocwqkmh' and mode='sandbox')
  then raise exception 'Wrong TEST project'; end if;
end $$;
create schema revenue26;
revoke all on schema revenue26 from public,anon,authenticated,service_role;
