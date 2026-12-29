-- Install with schema.sql. Does not create a job, issue a permit or enable collection.
-- Only the project operator can give an isolated, explicitly armed fixture a
-- short-lived clock. A fresh opaque ticket is spent before any due selection.
do $$
begin
 if current_setting('recovery26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or not exists(select from recovery26.config where mode='sandbox' and merchant='1376550' and enabled)
    then raise exception 'wrong_recovery_target'; end if;
end $$;
create table recovery26.clock (
  singleton boolean primary key default true check(singleton),
  deploy text not null check (deploy ~ '^[0-9a-f]{24}$'),
  expires_at timestamptz not null,
  ticket bytea,
  ticket_expires timestamptz,
  ticks int not null default 0,
  received int not null default 0
);
alter table recovery26.clock enable row level security;
revoke all on recovery26.clock from public,anon,authenticated,service_role;

create function public.rva_recovery26_tick(p_token text,p_deploy text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return false; end if;
  update recovery26.clock set ticket=null, ticket_expires=null, received=received+1
    where singleton and deploy=p_deploy and expires_at>clock_timestamp()
      and ticket_expires>clock_timestamp() and ticket=sha256(convert_to(p_token,'UTF8'));
  return found;
end $$;
revoke all on function public.rva_recovery26_tick(text,text) from public,anon,authenticated,service_role;
grant execute on function public.rva_recovery26_tick(text,text) to service_role;

create function recovery26.dispatch() returns void language plpgsql set search_path='' as $$
declare c recovery26.clock; v text;
begin
  select * into c from recovery26.clock where singleton for update;
  if not found or c.expires_at<=clock_timestamp() or c.ticks>=30 then
    if exists(select from cron.job where jobname='rva-recovery456' and command='select recovery26.dispatch()') then
      perform cron.unschedule('rva-recovery456');
    end if;
    return;
  end if;
  if not exists(select from recovery26.config where enabled and merchant='1376550' and mode='sandbox')
    then return; end if;
  v:=replace(gen_random_uuid()::text||gen_random_uuid()::text,'-','');
  update recovery26.clock set ticket=sha256(convert_to(v,'UTF8')),ticket_expires=clock_timestamp()+interval '25 seconds',
    ticks=ticks+1 where singleton;
  perform net.http_post(url:='https://deploy-preview-456--revitalizedacademy.netlify.app/api/recovery/tick',
    headers:='{"Content-Type":"application/json"}'::jsonb,body:=jsonb_build_object('token',v),timeout_milliseconds:=25000);
end $$;
create function recovery26.start_clock(p_deploy text) returns void language plpgsql set search_path='' as $$
declare deadline timestamptz;
begin
  if exists(select from cron.job where jobname='rva-recovery456') then raise exception 'clock_exists'; end if;
  select arm_until into strict deadline from recovery26.current_cycle
    where day_seconds=60 and arm_until>clock_timestamp() and arm_until<=clock_timestamp()+interval '15 minutes';
  insert into recovery26.clock(deploy,expires_at) values(p_deploy,deadline);
  perform cron.schedule('rva-recovery456','30 seconds','select recovery26.dispatch()');
end $$;
revoke all on function recovery26.start_clock(text),recovery26.dispatch() from public,anon,authenticated,service_role;
