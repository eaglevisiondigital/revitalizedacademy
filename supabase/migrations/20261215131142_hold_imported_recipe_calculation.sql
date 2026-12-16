begin;

-- Preserve each imported recipe and its review marker. The calculator writes
-- ingredient snapshots and the final recipe in one transaction. Rejecting its
-- final update rolls the entire operation back, including calls from old UIs.
create function private.hold_imported_recipe_calculation()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  raise exception using errcode = '23514',
    message = 'Nutrition calculation is paused for imported recipes pending editorial review.';
end;
$$;
revoke all on function private.hold_imported_recipe_calculation() from public, anon, authenticated, service_role;

create trigger hold_imported_recipe_calculation
before update of nutrition_calculation_meta, nutrition_calculated_at on public.recipes
for each row when (
  old.nutrition_calculation_meta ? 'cronometer_import'
  and (
    new.nutrition_calculated_at is distinct from old.nutrition_calculated_at
    or not coalesce(new.nutrition_calculation_meta ? 'cronometer_import', false)
  )
)
execute function private.hold_imported_recipe_calculation();

commit;
