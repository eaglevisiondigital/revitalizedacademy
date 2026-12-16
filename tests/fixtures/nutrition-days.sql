-- LOCAL TEST only. Reduced dependency tables and access stub for the CL-12
-- track, loaded into a disposable copy of the core fixture.
create table public.nutrition_diary_items(contact_id uuid,log_date date,meal_slot text,nutrient_snapshot jsonb);
create table public.nutrition_methodology_targets(methodology_id uuid,nutrient_id uuid,active bool,
  minimum_value numeric,target_value numeric,maximum_value numeric,updated_at timestamptz);
create table public.client_nutrient_targets(contact_id uuid,nutrient_id uuid,source text,active bool,
  minimum_value numeric,target_value numeric,maximum_value numeric,updated_at timestamptz);
create function private.client_nutrition_membership() returns public.client_access language plpgsql stable as $$
declare access public.client_access;
begin
  select ca.* into access from public.client_access ca where ca.user_id=auth.uid() and ca.status='active';
  if access.contact_id is null then raise insufficient_privilege; end if;
  return access;
end $$;
create function private.my_ai_coach_knowledge_available() returns boolean language sql stable as $$select true$$;
