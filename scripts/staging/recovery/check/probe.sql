-- Append only to the private probe456 copy of schema.sql in one TEST transaction.
-- No jobs until the SQL operator explicitly calls probe456.start(). No HTTP,
-- delivery worker, service grants on private objects or shared application rows.
do $$
begin
  if not exists(select from probe456.config where singleton and enabled
    and project_ref='nqijwrtgnivvkocwqkmh' and mode='sandbox'
    and merchant='1376550' and processor='ccprocessora' and currency='CAD')
    or exists(select from probe456.accounts) then raise exception 'invalid fixture'; end if;
  perform probe456.provision(gen_random_uuid(),gen_random_uuid(),clock_timestamp(),true);
end $$;

create table probe456.sessions (
  deploy text not null check(deploy ~ '^[0-9a-f]{24}$'),
  actor uuid not null references probe456.actors(actor),
  digest text unique check(digest ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  primary key(deploy,actor)
);
create table probe456.clock (
  singleton boolean primary key default true check(singleton),
  job_id bigint not null,
  started_at timestamptz not null,
  due_at timestamptz,
  ticks int not null default 0,
  stopped_at timestamptz
);
create table probe456.slots (
  slot integer primary key check(slot in (0,3,7)),
  attempt_id uuid unique not null references probe456.attempts(id),
  due_at timestamptz not null,
  started_at timestamptz not null,
  elapsed_seconds numeric not null check(elapsed_seconds>=slot*60),
  check(slot=7 or elapsed_seconds<case slot when 0 then 180 else 420 end)
);
alter table probe456.sessions enable row level security;
alter table probe456.clock enable row level security;
alter table probe456.slots enable row level security;

create function probe456.tick() returns void language plpgsql
set search_path='' set timezone='UTC' set lock_timeout='2s' as $$
declare
  c probe456.clock;
  m uuid;
  t timestamptz;
  q jsonb;
  a jsonb;
  actual_slot integer;
  expected_slot integer;
begin
  select * into strict c from probe456.clock where singleton for update;
  if c.stopped_at is not null then return; end if;
  t:=clock_timestamp();
  if t<c.started_at+interval '15 minutes' and c.ticks<90 then
    update probe456.clock set ticks=ticks+1 where singleton;
    select member into strict m from probe456.accounts where day_seconds=60 for update;
    if c.due_at is null then
      if not exists(select from probe456.current_cycle
        where member=m and version=2 and vault_id='fixture-v2' and cycle=2
          and arm_until is null and prior_decline is null and not locked)
        then return; end if;
      t:=clock_timestamp();
      update probe456.clock set due_at=t where singleton;
      update probe456.accounts set first_due=t where member=m;
      update probe456.invoices set due_at=t where member=m and cycle=2;
      perform probe456.arm(m);
      c.due_at:=t;
    end if;
    q:=probe456.command('due',null,'{}');
    if q is null then return; end if;
    a:=probe456.command('claim',null,q||'{"kind":"auto"}'::jsonb);
    if a->>'version' is distinct from '2' or a->>'vault_id' is distinct from 'fixture-v2'
      or a->>'kind' is distinct from 'auto' or a->>'merchant' is distinct from '1376550'
      or a->>'processor' is distinct from 'ccprocessora' or a->>'currency' is distinct from 'CAD'
      or a->>'amount_cents' is distinct from '9900'
      or a->'prior_decline' is distinct from q->'prior_decline'
      then raise exception 'unexpected automatic claim'; end if;
    select p.slot,x.started_at into strict actual_slot,t
      from probe456.attempts x join probe456.permits p on x.permit_id=p.id
      where x.member=m and x.id=(a->>'id')::uuid and x.actor is null and p.kind='auto';
    select case count(*) when 0 then 0 when 1 then 3 when 2 then 7 end
      into expected_slot from probe456.slots;
    if actual_slot is distinct from expected_slot then raise exception 'unexpected slot'; end if;
    perform probe456.command('finish',null,jsonb_build_object('id',a->>'id',
      'status','declined','category','soft','code','202','amount_cents',9900,'currency','CAD'));
    insert into probe456.slots(slot,attempt_id,due_at,started_at,elapsed_seconds)
      values(actual_slot,(a->>'id')::uuid,c.due_at,t,extract(epoch from t-c.due_at));
    if actual_slot<>7 then return; end if;
  end if;
  if exists(select from cron.job where jobid=c.job_id and jobname='rva-456-fixture-clock'
      and command='select probe456.tick()') then perform cron.unschedule(c.job_id); end if;
  update probe456.clock set stopped_at=clock_timestamp() where singleton;
end $$;

create function probe456.start() returns bigint language plpgsql set search_path='' as $$
declare job bigint;
begin
  lock table probe456.clock in exclusive mode;
  if exists(select from probe456.clock)
      or exists(select from cron.job where jobname='rva-456-fixture-clock')
      or not exists(select from probe456.config where singleton and enabled and mode='sandbox'
        and project_ref='nqijwrtgnivvkocwqkmh' and merchant='1376550'
        and processor='ccprocessora' and currency='CAD') then
    raise exception 'fixture unavailable'; end if;
  job:=cron.schedule('rva-456-fixture-clock','10 seconds','select probe456.tick()');
  insert into probe456.clock(job_id,started_at) values(job,clock_timestamp());
  return job;
end $$;

-- Two fixed synthetic actors. Login is deploy-bound, single-use per role
-- and accepts only a one-way digest. Revocation leaves a spent login row.
create function public.rva_probe456(p_op text,p_deploy text,p_digest text,p_role text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  who uuid;
  m uuid;
  role_name text;
  jobs jsonb;
  v int;
begin
  if p_digest is null or p_digest !~ '^[0-9a-f]{64}$' or p_deploy is null
    or p_deploy !~ '^[0-9a-f]{24}$' or jsonb_typeof(p_data) is distinct from 'object'
    or octet_length(p_data::text)>2048 then raise insufficient_privilege; end if;
  if p_op='login' and p_role in ('member','staff') and p_data='{}' then
    select actor into strict who from probe456.actors where enabled and scope=p_role;
    insert into probe456.sessions(deploy,actor,digest,expires_at)
      values(p_deploy,who,p_digest,clock_timestamp()+interval '12 minutes')
      on conflict do nothing;
    if not found then raise insufficient_privilege; end if;
    return jsonb_build_object('ok',true,'actor',who);
  end if;
  if p_role is not null then raise insufficient_privilege; end if;
  select a.actor,a.member,a.scope into who,m,role_name
    from probe456.sessions s join probe456.actors a on a.actor=s.actor
    where s.deploy=p_deploy and s.digest=p_digest and s.expires_at>clock_timestamp()
      and a.enabled for update of s;
  if not found then raise insufficient_privilege; end if;
  if p_op='logout' and p_data='{}' then
    update probe456.sessions set digest=null,expires_at=clock_timestamp()
      where deploy=p_deploy and actor=who;
    return '{"ok":true}';
  elsif p_op='status' and p_data='{}' then
    return probe456.command(p_op,who,p_data)||jsonb_build_object('actor',who);
  elsif p_op='paid' and role_name='member' and p_data='{}' then
    return probe456.command(p_op,who,p_data);
  elsif p_op='replace_claim' and role_name='member' and
      (p_data->>'version' in ('0','1') or (p_data->>'version'='2'
      and exists(select from probe456.current_cycle where member=m and state='past_due'))) then
    return probe456.command(p_op,who,p_data);
  elsif p_op='resend' and role_name='staff' then
    return probe456.command(p_op,who,p_data);
  elsif p_op='claim' and ((role_name='staff' and p_data->>'kind'='manual')
      or (role_name='member' and p_data->>'kind'='recover')) then
    return probe456.command(p_op,who,p_data);
  elsif p_op='replace_finish' and role_name='member' and who=m then
    select base_version+1 into v from probe456.replacements
      where member=m and id=(p_data->>'id')::uuid and status='processing';
    if not found or p_data->>'status' is distinct from 'success'
      or p_data->>'vault_id' is distinct from ('fixture-v'||v)
      or p_data->>'initial_transaction' is distinct from ('964560'||v)
      or p_data->>'last4' is distinct from ('0'||v||'0'||v)
      then raise insufficient_privilege; end if;
    return probe456.command(p_op,null,p_data);
  elsif p_op='finish' and exists(
    select from probe456.attempts x join probe456.permits p on x.permit_id=p.id
      where x.member=m and x.id=(p_data->>'id')::uuid and x.actor=who and x.status='processing'
      and ((p.kind='manual' and role_name='staff' and p_data->>'status'='declined'
        and p_data->>'category'='soft' and p_data->>'code'='202')
        or (p.kind='recover' and role_name='member' and x.version=3 and p_data->>'status'='success'
          and p_data->>'transaction_id'='9645621' and p_data->>'currency'='CAD'
          and p_data->'amount_cents'='9900'::jsonb))
    ) then
    return probe456.command(p_op,null,p_data);
  elsif p_op='letters' and role_name='staff' and p_data='{}' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id',o.id,'kind',o.kind,'recipient','test_inbox','invoice_id',o.invoice_id,
      'amount_cents',i.amount_cents,'currency',i.currency,'due_at',i.due_at,'attempt_id',o.attempt_id,
      'receipt_id',l.receipt_id,'next_retry_at',case when s.next_day>0 and s.version=o.version
        and not s.locked then s.next_at end,
      'card',jsonb_build_object('last4',c.last4,'expiry',to_char(c.expires_at-1,'YYYY-MM'),'version',c.version)
    ) order by o.queued_at,o.id),'[]'::jsonb) into jobs
      from probe456.outbox o join probe456.invoices i on i.id=o.invoice_id
      join probe456.cards c on c.member=o.member and c.version=o.version
      left join probe456.postings l on l.attempt_id=o.attempt_id
      left join probe456.current_cycle s on s.invoice_id=o.invoice_id
      where o.member=m;
    return jobs;
  end if;
  raise insufficient_privilege;
end $$;

revoke all on schema probe456 from public,anon,authenticated,service_role;
revoke all on all tables in schema probe456 from public,anon,authenticated,service_role;
revoke all on all functions in schema probe456 from public,anon,authenticated,service_role;
revoke all on all sequences in schema probe456 from public,anon,authenticated,service_role;
revoke all on function public.rva_probe456(text,text,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.rva_probe456(text,text,text,text,jsonb) to service_role;
notify pgrst, 'reload schema';
