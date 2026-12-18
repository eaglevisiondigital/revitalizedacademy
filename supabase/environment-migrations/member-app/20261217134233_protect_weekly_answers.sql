-- RLS limits who can review. Restrict what a reviewer can change as well.
-- Direct authenticated updates can only mark a submission reviewed or
-- revise its coach response. Member submissions go through the private RPC.
create function private.protect_weekly_answers() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated'
    and (new.template_id = tg_argv[0]::uuid or old.template_id = tg_argv[0]::uuid) then
    if old.status not in ('submitted','reviewed') or new.status <> 'reviewed'
       or new.reviewed_by is distinct from auth.uid() or new.reviewed_at is null
       or (to_jsonb(new) - array['coach_response','status','reviewed_by','reviewed_at','updated_at'])
          is distinct from
          (to_jsonb(old) - array['coach_response','status','reviewed_by','reviewed_at','updated_at']) then
      raise exception 'Only coach review fields may be updated' using errcode = '42501';
    end if;
  end if;
  return new;
end $$;
revoke all on function private.protect_weekly_answers() from public,anon,authenticated;
do $$
declare
  weekly uuid;
begin
  select id into strict weekly from public.checkin_templates
    where template_key='weekly-revitalized-checkin' and active and metadata->>'version'='rva-weekly-v2';
  execute format('create trigger protect_weekly_answers before update on public.client_checkins
    for each row execute function private.protect_weekly_answers(%L)',weekly);
end $$;
