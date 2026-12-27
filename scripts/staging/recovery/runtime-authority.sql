-- Uninstalled, review-only forward source for the isolated #456 TEST lane.
-- Depends on schema.sql, clock.sql, phase-a.sql, PostgreSQL 17 and a separately
-- provisioned, dedicated PostgREST role. No role, setting, policy, exercise,
-- permission row, schedule or operating approval is created here.
begin;
do $$
begin
  if pg_is_in_recovery()
    or current_setting('recovery26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or rtrim(current_setting('app.settings.supabase_url',true),'/')
       is distinct from 'https://nqijwrtgnivvkocwqkmh.supabase.co'
    or not exists(select from recovery26.config where singleton and enabled and mode='sandbox'
      and merchant='1376550' and processor='ccprocessora' and project_ref='nqijwrtgnivvkocwqkmh' and currency='CAD')
    or exists(select from recovery26.exercises) or exists(select from recovery26.accounts)
    or exists(select from recovery26.clock) or exists(select from cron.job where jobname='rva-recovery456')
    then raise exception 'review_target_not_empty_or_unverified'; end if;
  if not exists(select from pg_roles r where r.rolname='rva456_policy_reader'
      and not (r.rolcanlogin or r.rolsuper or r.rolbypassrls or r.rolcreaterole or r.rolcreatedb or r.rolreplication)
      and not exists(select from pg_auth_members where member=r.oid)
      and not pg_has_role('anon',r.oid,'MEMBER') and not pg_has_role('authenticated',r.oid,'MEMBER')
      and not pg_has_role('service_role',r.oid,'MEMBER'))
    then raise exception 'dedicated_policy_reader_required'; end if;
end $$;

-- Keep reviewed bytes, never a jsonb serialization. A new publication advances
-- the pointer under the same exercise lock as stop and the service dispatcher.
-- Zero has no policy. The extra bigint value is reserved for stop at MAX_SAFE_INTEGER.
alter table recovery26.exercises add column policy_revision bigint not null default 0
  check(policy_revision between 0 and 9007199254740991
    or (policy_revision=9007199254740992 and stopped_at is not null));
create table recovery26.runtime_policies (
  exercise_id uuid not null references recovery26.exercises,
  revision bigint not null check(revision between 1 and 9007199254740991),
  policy_text text not null check(octet_length(policy_text) between 1 and 8192
    and policy_text is json object with unique keys),
  policy_digest text not null check(policy_digest=encode(sha256(convert_to(policy_text,'UTF8')),'hex')),
  primary key(exercise_id,revision)
);
alter table recovery26.runtime_policies enable row level security;
create function recovery26.keep_policy_history() returns trigger language plpgsql set search_path='' as $$
begin
  raise exception 'policy_history_is_immutable';
end $$;
create trigger keep_policy_history before update or delete on recovery26.runtime_policies
  for each row execute function recovery26.keep_policy_history();

-- Attach invalidation to the UPDATE in recovery26.stop_exercise itself.
-- Its preparation, case, slot, permit, ticket and dedicated cron cleanup all
-- remain in the original transaction. No current or future policy can reopen it.
create function recovery26.guard_revision() returns trigger language plpgsql set search_path='' as $$
begin
  if old.stopped_at is not null then raise exception 'permanently_stopped'; end if;
  if tg_op='DELETE' then return old; end if;
  if new.stopped_at is not null then
    new.enabled:=false;
    new.policy_revision:=old.policy_revision+1;
  elsif new.policy_revision<old.policy_revision or new.policy_revision>9007199254740991 then
    raise exception 'invalid_revision';
  end if;
  return new;
end $$;
create trigger guard_revision before update or delete on recovery26.exercises
  for each row execute function recovery26.guard_revision();

create function recovery26.runtime_binding(e recovery26.exercises)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('repository','eaglevisiondigital/revitalizedacademy',
    'pr',456,'branch','codex/rva-recovery-test-20261226',
    'site','ece0f6f3-6c3d-46e6-bb51-95ce1ccefb06','context','deploy-preview','published',false,
    'origin','https://deploy-preview-456--revitalizedacademy.netlify.app',
    'project','nqijwrtgnivvkocwqkmh','mode','sandbox','currency','CAD',
    'merchant','1376550','processor','ccprocessora','instance','8548094',
    'head',(e).head,'deploy',(e).deploy)
$$;

create function recovery26.policy_time(v jsonb) returns timestamptz
language plpgsql stable set search_path='' set timezone='UTC' as $$
declare t timestamptz;
begin
  if (jsonb_typeof(v)='string' and (v#>>'{}') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$')
    is not true then raise exception 'invalid_policy_time'; end if;
  t:=(v#>>'{}')::timestamptz;
  if to_char(t,'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') is distinct from (v#>>'{}')
    then raise exception 'invalid_policy_time'; end if;
  return t;
end $$;

-- Private invoker-only publication. The operator supplies an independently
-- reviewed digest. This neither enables the exercise nor grants a Phase A slot.
create function recovery26.publish_policy(ref uuid,source_text text,reviewed_digest text)
returns void language plpgsql set search_path='' as $$
declare
  e recovery26.exercises;
  doc jsonb;
  rev bigint;
  starts timestamptz;
  expires timestamptz;
  permission record;
  deadline timestamptz;
  key_name text;
  job jsonb;
begin
  select * into strict e from recovery26.exercises where id=ref for update;
  if (e.stopped_at is null and octet_length(source_text) between 1 and 8192
    and source_text is json object with unique keys
    and reviewed_digest=encode(sha256(convert_to(source_text,'UTF8')),'hex')) is not true
    then raise exception 'publication_held'; end if;
  doc:=source_text::jsonb;
  rev:=(doc->>'revision')::bigint;
  starts:=recovery26.policy_time(doc->'starts_at');
  expires:=recovery26.policy_time(doc->'expires_at');
  if (doc-array['binding','revision','exercise_id','head','deploy','starts_at','expires_at','allow','actors',
      'attested','api_digest','signing_digest','identity_digest','deliver_digest','delivery']='{}'
    and doc->'binding'=recovery26.runtime_binding(e) and doc->'revision'=to_jsonb(rev)
    and rev>e.policy_revision and rev<=9007199254740991
    and e.id<>'00000000-0000-0000-0000-000000000000'::uuid and doc->'exercise_id'=to_jsonb(e.id)
    and doc->'head'=to_jsonb(e.head) and doc->'deploy'=to_jsonb(e.deploy)
    and e.starts_at<=starts and starts<expires and expires<=e.expires_at and expires>clock_timestamp()
    and jsonb_typeof(doc->'allow')='object' and jsonb_typeof(doc->'actors')='array'
    and jsonb_array_length(doc->'actors')<=3) is not true then raise exception 'invalid_policy'; end if;
  -- Only synthetic actor pins and role digests belong in the reviewed text.
  if exists(select from jsonb_array_elements(doc->'actors') a where
      (a-array['id','email']='{}' and a->'id'=to_jsonb((a->>'id')::uuid)
        and a->>'id'<>'00000000-0000-0000-0000-000000000000'
        and a->>'email' ~ '^(member|financial)-[a-f0-9]{16}@recovery456[.]invalid$') is not true)
    or exists(select from jsonb_array_elements(doc->'actors') a
      having count(distinct a->>'id')<>count(*) or count(distinct a->>'email')<>count(*)
        or count(*) filter(where a->>'email' like 'member-%')>2
        or count(*) filter(where a->>'email' like 'financial-%')>1)
    then raise exception 'invalid_actors'; end if;
  foreach key_name in array array['api_digest','signing_digest','identity_digest','deliver_digest'] loop
    if doc?key_name and (jsonb_typeof(doc->key_name)='string' and doc->>key_name ~ '^[0-9a-f]{64}$') is not true
      then raise exception 'invalid_digest'; end if;
  end loop;
  if doc?'attested' and jsonb_typeof(doc->'attested') is distinct from 'boolean'
    then raise exception 'invalid_attestation'; end if;
  if doc?'delivery' then
    job:=doc->'delivery';
    if (job-array['invoice_id','attempt_id','job_id','kind']='{}'
      and job->>'kind' in ('failure','past_due','resend','success')) is not true
      then raise exception 'invalid_delivery'; end if;
    foreach key_name in array array['invoice_id','attempt_id','job_id'] loop
      if (job->key_name=to_jsonb((job->>key_name)::uuid) and job->>key_name<>'00000000-0000-0000-0000-000000000000')
        is not true then raise exception 'invalid_delivery'; end if;
    end loop;
  end if;
  for permission in select * from jsonb_each(doc->'allow') loop
    deadline:=recovery26.policy_time(permission.value);
    if permission.key not in ('login','logout','status','paid','programs','workouts','habits','nutrition',
        'progress','fields','replace','retry','recover','tick','resend','identity','webhook','deliver',
        'day0','day3','day7','test_mode_status','profile','validate','sale','transaction','vault','mail_claim','mail_send')
      or deadline<=starts or deadline>expires then raise exception 'invalid_permission'; end if;
  end loop;
  insert into recovery26.runtime_policies(exercise_id,revision,policy_text,policy_digest)
    values(ref,rev,source_text,reviewed_digest);
  -- A ticket issued under another revision must not cross the cutover.
  -- Retain consumed requests and reservations for reconciliation.
  update recovery26.clock set ticket=null,ticket_expires=null where deploy=e.deploy;
  update recovery26.tick_requests t set expires_at=least(t.expires_at,clock_timestamp())
    from recovery26.cases c where c.exercise_id=e.id and t.invoice_id=c.invoice_id;
  update recovery26.exercises set policy_revision=rev where id=ref;
end $$;

-- One source for read decisions, scheduled dispatch and privileged commands.
-- Never accept an operation name that is only a step. All times are DB wall time.
create function recovery26.current_policy(e recovery26.exercises,op text,steps text[])
returns recovery26.runtime_policies language plpgsql stable set search_path='' as $$
declare
  p recovery26.runtime_policies;
  doc jsonb;
  k text;
  t timestamptz;
begin
  select * into strict p from recovery26.runtime_policies
    where exercise_id=e.id and revision=e.policy_revision;
  doc:=p.policy_text::jsonb;
  t:=clock_timestamp();
  if (not pg_is_in_recovery() and current_setting('transaction_isolation')='read committed'
    and e.enabled and e.stopped_at is null and e.identity_attested and e.starts_at<=t and e.expires_at>t
    and rtrim(current_setting('app.settings.supabase_url',true),'/')='https://nqijwrtgnivvkocwqkmh.supabase.co'
    and exists(select from recovery26.config where singleton and enabled and mode='sandbox'
      and project_ref='nqijwrtgnivvkocwqkmh' and merchant='1376550' and processor='ccprocessora' and currency='CAD')
    and p.policy_digest=encode(sha256(convert_to(p.policy_text,'UTF8')),'hex')
    and doc->'revision'=to_jsonb(p.revision) and doc->'exercise_id'=to_jsonb(e.id)
    and doc->'binding'=recovery26.runtime_binding(e) and doc->'head'=to_jsonb(e.head) and doc->'deploy'=to_jsonb(e.deploy)
    and recovery26.policy_time(doc->'starts_at')<=t and t<recovery26.policy_time(doc->'expires_at')
    and op in ('login','logout','status','paid','programs','workouts','habits','nutrition','progress','fields',
      'replace','retry','recover','tick','resend','identity','webhook','deliver')
    and (op not in ('identity','webhook','fields','replace','tick','retry','recover')
      or (doc->'attested'='true'::jsonb and doc->'api_digest'<>doc->'signing_digest'))
    and (op not in ('identity','deliver') or (doc?(op||'_digest')
      and doc->'identity_digest' is distinct from doc->'deliver_digest'))
    and (op<>'deliver' or doc?'delivery')
    and steps is not null) is not true then raise exception 'policy_held'; end if;
  foreach k in array array_prepend(op,steps) loop
    if (recovery26.policy_time(doc->'allow'->k)>t) is not true then raise exception 'permission_held'; end if;
  end loop;
  return p;
end $$;

-- Read-only, one statement snapshot on the primary. The random nonce binds
-- the response to one uncached read. It never confers a reusable grant.
create function public.rva_recovery456_decision(p_binding jsonb,p_op text,p_nonce uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare e recovery26.exercises; p recovery26.runtime_policies;
begin
  if current_setting('role',true) is distinct from 'rva456_policy_reader'
    or p_nonce is null or p_nonce='00000000-0000-0000-0000-000000000000'::uuid
    then raise exception 'policy_held'; end if;
  select * into strict e from recovery26.exercises where enabled and stopped_at is null
    and deploy=p_binding->>'deploy' and head=p_binding->>'head';
  if p_binding is distinct from recovery26.runtime_binding(e) then raise exception 'policy_held'; end if;
  p:=recovery26.current_policy(e,p_op,'{}');
  return jsonb_build_object('nonce',p_nonce,'op',p_op,'enabled',true,'stopped',false,
    'revision',p.revision,'policy_digest',p.policy_digest,'policy',p.policy_text);
end $$;

-- The existing scheduler holds the exercise lock before checking clock_allowed.
-- Its private HTTP dispatch must also close on missing or expired tick authority.
alter function recovery26.clock_allowed(text) rename to clock_allowed_phase_a;
create function recovery26.clock_allowed(build text) returns boolean language plpgsql set search_path='' as $$
declare e recovery26.exercises;
begin
  select * into strict e from recovery26.exercises where deploy=build;
  perform recovery26.current_policy(e,'tick','{}');
  return recovery26.clock_allowed_phase_a(build);
exception when others then return false;
end $$;

-- Move the old entry point outside the exposed schema and retire its grants.
revoke all on function public.rva_recovery456(jsonb,text,uuid,jsonb)
  from public,anon,authenticated,service_role,rva456_policy_reader;
alter function public.rva_recovery456(jsonb,text,uuid,jsonb) rename to rva_recovery456_phase_a;
alter function public.rva_recovery456_phase_a(jsonb,text,uuid,jsonb) set schema recovery26;

create function public.rva_recovery456(p_scope jsonb,p_action text,p_actor uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  e recovery26.exercises;
  p recovery26.runtime_policies;
  op text:=p_scope->>'op';
  rid uuid:=(p_scope->>'request_id')::uuid;
  original jsonb;
  doc jsonb;
  steps text[]:='{}';
  day_slot text;
begin
  if current_setting('role',true) is distinct from 'service_role' then raise exception 'forbidden'; end if;
  select * into strict e from recovery26.exercises where id=(p_scope->>'exercise_id')::uuid for update;
  original:=jsonb_build_object('exercise_id',e.id,'deploy',e.deploy,'head',e.head,'request_id',rid,'op',op);
  if op in ('identity','fields') then steps:=array['test_mode_status','profile'];
  elsif op='replace' then steps:=array['test_mode_status','profile','validate','transaction'];
  elsif op='deliver' then steps:=array['mail_claim','mail_send'];
  elsif op in ('retry','recover') or (op='tick' and p_action not in ('tick','due')) then
    steps:=array['test_mode_status','profile','sale','transaction','webhook'];
    if op='tick' then
      select 'day'||s.next_day::text into strict day_slot from recovery26.cases c
        join recovery26.current_cycle s on s.invoice_id=c.invoice_id where c.exercise_id=e.id and c.enabled;
      steps:=array_append(steps,day_slot);
    end if;
  end if;
  if p_action in ('authorize','mail_authorize') then steps:=array_append(steps,p_data->>'step'); end if;
  p:=recovery26.current_policy(e,op,steps);
  if p_scope is distinct from (original||jsonb_build_object('revision',p.revision,'policy_digest',p.policy_digest))
    then raise exception 'stale_policy'; end if;
  doc:=p.policy_text::jsonb;
  if p_actor is not null and not exists(select from jsonb_array_elements(doc->'actors') a
      where a->'id'=to_jsonb(p_actor)) then raise exception 'actor_held'; end if;
  if op='deliver' and (case when p_action='mail_finish' then p_data->'id'=doc->'delivery'->'job_id'
      else p_data-'step'=(doc->'delivery'||jsonb_build_object('exercise_id',e.id)) end) is not true
    then raise exception 'job_held'; end if;
  -- Phase A still enforces its exact original scope, action order, actor,
  -- expiration, slot, permit and evidence checks under the same lock.
  return recovery26.rva_recovery456_phase_a(original,p_action,p_actor,p_data);
end $$;

revoke all on schema recovery26 from public,anon,authenticated,service_role,rva456_policy_reader;
revoke all on all tables in schema recovery26 from public,anon,authenticated,service_role,rva456_policy_reader;
revoke all on all sequences in schema recovery26 from public,anon,authenticated,service_role,rva456_policy_reader;
revoke all on all functions in schema recovery26 from public,anon,authenticated,service_role,rva456_policy_reader;
revoke all on function public.rva_recovery26(text,uuid,jsonb),public.rva_recovery26_tick(text,text),
  public.rva_recovery456_decision(jsonb,text,uuid),public.rva_recovery456(jsonb,text,uuid,jsonb)
  from public,anon,authenticated,service_role,rva456_policy_reader;
grant execute on function public.rva_recovery456_decision(jsonb,text,uuid) to rva456_policy_reader;
grant execute on function public.rva_recovery456(jsonb,text,uuid,jsonb) to service_role;
commit;
