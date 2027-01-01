-- Use the same six core app benefits as Foundations. A coaching package can
-- have more benefits. Preserve its authored limits, labels and exclusions.
begin;

create function private.seed_coaching_app_benefits(p_program text)
returns void language sql security definer set search_path='' as $$
  insert into public.program_entitlement_templates(program_code,entitlement_key,label)
  select p.program_code,b.key,b.label
  from public.program_catalog p
  cross join (values
    ('platform_access','Member Dashboard'),('nutrition_plans','Nutrition'),
    ('fitness_plans','Workouts'),('tracking','Nutrition/workout tracking'),
    ('biometrics','Personal biometric recording'),('habit_builder','Habit building')
  ) b(key,label)
  where p.program_code=p_program and p.program_type='coaching' and p.active
  on conflict(program_code,entitlement_key) do nothing
$$;

-- Creating a new benefit template ordinarily reprojects *every* benefit on
-- every membership. Avoid rewriting any personalized or inactive grants in
-- this backfill. This transaction holds the table lock through re-enable.
lock table public.program_catalog,public.client_memberships,public.program_entitlement_templates,
  public.membership_entitlements in share row exclusive mode nowait;
do $$
begin
  if not exists(select from pg_catalog.pg_trigger where tgrelid='public.program_entitlement_templates'::regclass
      and tgname='sync_entitlement_template_to_memberships_trigger' and tgenabled='O') then
    raise exception 'Review the membership benefit synchronization trigger before upgrading';
  end if;
end $$;
alter table public.program_entitlement_templates disable trigger sync_entitlement_template_to_memberships_trigger;
do $$
declare code text;
begin
  for code in select program_code from public.program_catalog where active and program_type='coaching' loop
    perform private.seed_coaching_app_benefits(code);
  end loop;
end $$;
alter table public.program_entitlement_templates enable trigger sync_entitlement_template_to_memberships_trigger;

insert into public.membership_entitlements(membership_id,entitlement_key,label,limit_value,reset_cadence,metadata)
select cm.id,t.entitlement_key,t.label,t.limit_value,t.reset_cadence,t.metadata
from public.client_memberships cm
join public.program_catalog p on p.program_code=cm.program_code
join public.program_entitlement_templates t on t.program_code=cm.program_code
where p.program_type='coaching' and p.active and cm.status in ('active','pending') and t.active
  and t.entitlement_key in ('platform_access','nutrition_plans','fitness_plans','tracking','biometrics','habit_builder')
on conflict(membership_id,entitlement_key) do nothing;

-- Only new catalog entries. Editing the program type in Manage Programs
-- must not become an alternative to the separate benefits permission.
create function private.new_coaching_app_benefits()
returns trigger language plpgsql security definer set search_path='' as $$
begin
  perform private.seed_coaching_app_benefits(new.program_code);
  return new;
end $$;
revoke all on function private.new_coaching_app_benefits(),private.seed_coaching_app_benefits(text)
  from public,anon,authenticated,service_role;
create trigger new_coaching_app_benefits after insert on public.program_catalog
  for each row when(new.program_type='coaching' and new.active)
  execute function private.new_coaching_app_benefits();
commit;
