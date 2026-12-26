-- Fictional subjects only, confined to this private schema. Neither the
-- sign-in form nor a caller can choose a seat, permissions or contact scope.
create table revenue26.reviewers(
  subject uuid primary key,
  seat text unique check (seat in ('justyn','elle')),
  staff_role text not null check (staff_role in ('owner','financial','coach','admin')),
  active boolean not null default true,
  onboarded boolean not null default true,
  all_contacts boolean not null default false,
  denied text[] not null default '{}',
  check (seat is null or staff_role='owner')
);
create table revenue26.assignments (
  subject uuid references revenue26.reviewers, contact integer references revenue26.members,
  primary key(subject,contact)
);
create table revenue26.sessions(
  digest text primary key check(digest ~ '^[0-9a-f]{64}$'),
  deploy text not null check(deploy ~ '^[0-9a-f]{24}$'),
  subject uuid not null references revenue26.reviewers,
  expires timestamptz not null
);

-- Two TEST substitutes for the named seats. A third owner, an admin, a
-- coach, a suspended actor and a financial user with an override are controls.
insert into revenue26.reviewers(subject,seat,staff_role,active,all_contacts,denied) values
  ('26000000-0000-4000-8000-000000000001','justyn','owner',true,true,'{}'),
  ('26000000-0000-4000-8000-000000000002','elle','owner',true,true,'{}'),
  ('26000000-0000-4000-8000-000000000003',null,'financial',true,false,'{}'),
  ('26000000-0000-4000-8000-000000000004',null,'owner',true,true,'{}'),
  ('26000000-0000-4000-8000-000000000005',null,'admin',true,true,'{}'),
  ('26000000-0000-4000-8000-000000000006',null,'coach',true,false,'{}'),
  ('26000000-0000-4000-8000-000000000007',null,'financial',false,false,'{}'),
  ('26000000-0000-4000-8000-000000000008',null,'financial',true,false,'{finance.view}');
insert into revenue26.assignments
  select subject,c from revenue26.reviewers cross join generate_series(1,2) c
  where staff_role in ('financial','coach');

-- Same permission keys as staff_has_permission and the owner billing report.
-- Consult the installed role defaults, never a private member/staff record.
-- TEST actors can only lose permissions relative to their role.
create function revenue26.authorize(p_subject uuid) returns text
language plpgsql stable security invoker set search_path='' as $$
declare a revenue26.reviewers; required text[]:=array['finance.view','crm.view']; audience text;
begin
  select * into a from revenue26.reviewers where subject=p_subject and active and onboarded;
  if not found then return null; end if;
  if a.staff_role='owner' and a.all_contacts and a.seat in ('justyn','elle') then
    required:=required||array['analytics.view','finance.manage'];
    audience:='founder';
  elsif a.staff_role='financial' and a.seat is null and not a.all_contacts
    and exists(select from revenue26.assignments where subject=p_subject) then
    audience:='staff';
  else return null; end if;
  if a.denied && required or exists (
    select from unnest(required) k where not exists(
      select from public.staff_role_permission_defaults d
      where d.role::text=a.staff_role and d.permission_key=k and d.allowed is true
    )
  ) then return null; end if;
  return audience;
end $$;

-- A session is issued by the TEST function after a deploy-bound sign-in.
-- Expiry, logout, revocation and contact assignment are enforced server-side.
create function public.rva_revenue26(p_op text,p_deploy text,p_digest text,
  p_subject uuid default null,p_period text default null,p_day date default null)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare who uuid; audience text; contacts integer[]; report jsonb;
begin
  if p_digest is null or p_digest !~ '^[a-f0-9]{64}$'
    or p_deploy is null or p_deploy !~ '^[a-f0-9]{24}$' then raise insufficient_privilege; end if;
  if p_op='login' and p_subject is not null and p_day is null and p_period is null then
    if revenue26.authorize(p_subject) is null then return null; end if;
    delete from revenue26.sessions where expires<=clock_timestamp();
    insert into revenue26.sessions values(p_digest,p_deploy,p_subject,clock_timestamp()+interval '15 minutes');
    return '{"ok":true}';
  end if;
  if p_subject is not null then raise insufficient_privilege; end if;
  if p_op='logout' and p_day is null and p_period is null then
    delete from revenue26.sessions where digest=p_digest and deploy=p_deploy;
    return '{"ok":true}';
  end if;
  if p_op is distinct from 'report' then raise insufficient_privilege; end if;
  select subject into who from revenue26.sessions
    where digest=p_digest and deploy=p_deploy and expires>clock_timestamp();
  audience:=revenue26.authorize(who);
  if audience is null then return null; end if;
  if audience='staff' then
    contacts:=array(select contact from revenue26.assignments where subject=who);
    if cardinality(contacts)=0 then return null; end if;
  end if;
  report:=revenue26.summary(p_period,p_day,contacts);
  if audience='staff' then
    select jsonb_object_agg(k,report->k) into report from unnest(array[
      'period','start','end','currency','failed_count','recovered_count',
      'issued_count','issued_cents','paid_count','paid_cents','outstanding_count','outstanding_cents']) k;
  end if;
  return jsonb_build_object('audience',audience)||report;
end $$;

do $$
declare item text;
begin
  for item in select relname from pg_class where relnamespace='revenue26'::regnamespace and relkind='r' loop
    execute format('alter table revenue26.%I enable row level security', item);
  end loop;
end $$;
revoke all on all tables in schema revenue26 from public,anon,authenticated,service_role;
revoke all on all functions in schema revenue26 from public,anon,authenticated,service_role;
revoke all on function public.rva_revenue26(text,text,text,uuid,text,date) from public,anon,authenticated,service_role;
grant execute on function public.rva_revenue26(text,text,text,uuid,text,date) to service_role;
notify pgrst, 'reload schema';
