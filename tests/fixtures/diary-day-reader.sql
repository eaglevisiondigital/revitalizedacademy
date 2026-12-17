-- Scope and selected date are passed through the original one-argument
-- contract. Return only fields under test, not diary or profile contents.
create function public.get_my_client_nutrition(p_log_date date)
returns jsonb language sql stable security definer set search_path='' as $$
  select jsonb_build_object('date',p_log_date,'source',t.source,'value',t.target_value)
  from private.effective_nutrient_targets_for_contact((private.client_nutrition_membership()).contact_id) t
  where nutrient_key='protein_g';
$$;
