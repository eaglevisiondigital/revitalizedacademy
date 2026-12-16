-- Forward change for the existing Track 3 diary only. Preserve its reference
-- values and priority. A deliberate empty override must never turn a general
-- reference into a personal or coach-assigned goal.
BEGIN;

create or replace function private.effective_nutrient_targets_for_contact(p_contact_id uuid)
returns table(
  nutrient_key text,
  name text,
  unit text,
  category text,
  default_visible boolean,
  minimum_value numeric,
  target_value numeric,
  maximum_value numeric,
  source text
)
language sql
stable
security definer
set search_path=''
as $$
  with active_methodology as (
    select t.methodology_id
    from public.client_meal_plans cmp
    join public.meal_plan_templates t on t.id=cmp.template_id
    where cmp.contact_id=p_contact_id
      and cmp.status='active'
      and cmp.starts_on<=current_date
      and (cmp.ends_on is null or cmp.ends_on>=current_date)
    order by cmp.starts_on desc,cmp.created_at desc
    limit 1
  ),
  program_targets as (
    select mt.nutrient_id,mt.minimum_value,mt.target_value,mt.maximum_value,'program'::text source,2 priority,mt.updated_at
    from public.nutrition_methodology_targets mt
    join active_methodology am on am.methodology_id=mt.methodology_id
    where mt.active=true
  ),
  client_targets as (
    select ct.nutrient_id,ct.minimum_value,ct.target_value,ct.maximum_value,ct.source,
      case ct.source when 'coach' then 1 when 'program' then 2 when 'member' then 3 else 4 end priority,
      ct.updated_at
    from public.client_nutrient_targets ct
    where ct.contact_id=p_contact_id and ct.active=true
  ),
  reference_targets(nutrient_key, target_value) as (
    -- Labeling references for a 2,000 kcal diet, plus a general water baseline.
    -- Coach and assigned-program settings take precedence.
    values ('energy_kcal', 2000::numeric), ('protein_g', 50), ('carbohydrate_g', 275),
           ('fat_g', 78), ('fiber_g', 28), ('water_g', 2000)
  ),
  ranked as (
    select x.*,row_number() over(partition by nutrient_id order by priority,updated_at desc) rn
    from (
      select * from client_targets
      union all
      select * from program_targets
    ) x
  )
  select c.nutrient_key,c.name,c.unit,c.category,c.default_visible,
         r.minimum_value,
         case when r.nutrient_id is null
           then ref.target_value else r.target_value end,
         r.maximum_value,
         coalesce(r.source, case when ref.target_value is not null then 'program_reference' end)
  from public.nutrition_nutrient_catalog c
  left join ranked r on r.nutrient_id=c.id and r.rn=1
  left join reference_targets ref on ref.nutrient_key=c.nutrient_key
  where c.active=true
  order by c.default_visible desc,c.sort_order,c.name
$$;

revoke all on function private.effective_nutrient_targets_for_contact(uuid) from public, anon, authenticated;

COMMIT;
