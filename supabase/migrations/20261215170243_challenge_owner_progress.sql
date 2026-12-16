begin;

-- A creator can take part without a client account. Never create a client
-- enrollment, award points or write to a client's health history here.
create table private.challenge_owner_entries (
  challenge_id uuid not null references public.wellness_challenges(id) on delete cascade,
  actor uuid not null references auth.users(id) on delete cascade,
  goal_type text not null,
  metric text not null,
  day date not null,
  value numeric not null check (value between 0 and 999999999.99 and value = round(value, 2)),
  revision uuid not null default gen_random_uuid(),
  primary key (challenge_id, actor, goal_type, metric, day)
);
create index challenge_owner_by_actor on private.challenge_owner_entries(actor);
alter table private.challenge_owner_entries enable row level security;
revoke all on private.challenge_owner_entries from public, anon, authenticated, service_role;

-- Preserve the shared library's learning.manage editor policy. Prevent a
-- browser claiming another creator's definition or forging attribution.
create function private.check_challenge_creator() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if current_user = 'authenticated' then
    if private.active_staff_session() is not true
       or (tg_op = 'INSERT' and new.created_by is distinct from auth.uid())
       or (tg_op = 'UPDATE' and new.created_by is distinct from old.created_by)
    then raise insufficient_privilege; end if;
    new.updated_at := clock_timestamp();
  end if;
  return new;
end $$;
revoke all on function private.check_challenge_creator() from public, anon, authenticated, service_role;
create trigger check_challenge_creator before insert or update on public.wellness_challenges
for each row execute function private.check_challenge_creator();

create function private.challenge_owner_progress(
  p_challenge uuid, p_value numeric, p_day date, p_definition timestamptz, p_revision uuid
) returns jsonb
language plpgsql security definer set search_path = '' set timezone = 'UTC' as $$
declare
  uid uuid := auth.uid();
  today date := statement_timestamp()::date;
  c public.wellness_challenges;
  entry private.challenge_owner_entries;
  metric_key text;
  total numeric;
  can_record boolean;
begin
  if uid is null or private.active_staff_session() is not true
     or private.staff_has_permission(uid, 'learning.manage') is not true
  then raise insufficient_privilege; end if;

  -- Serialize with definition edits and other writes, including a first entry
  -- from a second tab where both clients saw a null revision.
  select * into c from public.wellness_challenges
  where id = p_challenge and created_by = uid and status in ('published', 'active', 'completed')
  for update;
  if not found then raise insufficient_privilege; end if;
  can_record := c.status <> 'completed' and today between c.starts_on and c.ends_on;
  metric_key := case when c.goal_type = 'metric' then c.target_key else '' end;
  select * into entry from private.challenge_owner_entries
  where challenge_id = c.id and actor = uid and goal_type = c.goal_type and metric = metric_key and day = today;

  if p_value is not null then
    if not can_record then raise insufficient_privilege; end if;
    if p_value not between 0 and 999999999.99 or p_value <> round(p_value, 2)
    then raise invalid_parameter_value; end if;
    if p_day is distinct from today or p_definition is distinct from c.updated_at
       or p_revision is distinct from entry.revision
    then raise exception 'Reopen My progress before saving' using errcode = '40001'; end if;
    insert into private.challenge_owner_entries(challenge_id, actor, goal_type, metric, day, value)
    values (c.id, uid, c.goal_type, metric_key, today, p_value)
    on conflict (challenge_id, actor, goal_type, metric, day)
    do update set value = excluded.value, revision = excluded.revision
    returning * into entry;
  elsif p_day is not null or p_definition is not null or p_revision is not null then
    raise invalid_parameter_value;
  end if;

  select coalesce(case c.aggregation
    when 'sum' then sum(value)
    when 'average' then avg(value)
    when 'count' then count(*)::numeric
    when 'latest' then (array_agg(value order by day desc))[1]
  end, 0) into total
  from private.challenge_owner_entries
  where challenge_id = c.id and actor = uid and goal_type = c.goal_type and metric = metric_key
    and day between c.starts_on and c.ends_on;

  return jsonb_build_object(
    'title', c.title, 'unit', c.unit, 'target', c.target_value, 'aggregation', c.aggregation,
    'total', total, 'day', today, 'entry', entry.value, 'can_record', can_record,
    'definition', c.updated_at, 'revision', entry.revision
  );
end $$;

create function public.challenge_owner_progress(
  p_challenge uuid, p_value numeric default null, p_day date default null,
  p_definition timestamptz default null, p_revision uuid default null
) returns jsonb language sql security invoker set search_path = '' as $$
  select private.challenge_owner_progress(p_challenge, p_value, p_day, p_definition, p_revision);
$$;
revoke all on function private.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid),
  public.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid) from public, anon, authenticated, service_role;
grant execute on function private.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid),
  public.challenge_owner_progress(uuid,numeric,date,timestamptz,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
