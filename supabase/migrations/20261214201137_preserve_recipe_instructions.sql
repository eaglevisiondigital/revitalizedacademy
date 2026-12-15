begin;

-- The nutrition import cleared recipes.instructions, saving the previous
-- method on the same row. Recover it once, so a later editorial deletion
-- stays deleted. Never join by title, publish drafts or expose import metadata.
update public.recipes r
set instructions = r.nutrition_calculation_meta #>> '{cronometer_import,previous_record,instructions}',
    updated_at = now()
where r.status = 'published'
  and coalesce(r.instructions, '') !~ '[^[:space:]]'
  and r.nutrition_calculation_meta #>> '{cronometer_import,source_id}' ~ '^[0-9]+$'
  and jsonb_typeof(r.nutrition_calculation_meta #> '{cronometer_import,previous_record,instructions}') = 'string'
  and r.nutrition_calculation_meta #>> '{cronometer_import,previous_record,instructions}' ~ '[^[:space:]]'
  -- An amount without a comment is a serving label, not a method.
  and r.nutrition_calculation_meta #>> '{cronometer_import,previous_record,instructions}'
      !~* '^[[:space:]]*Amount:[^\r\n]*[[:space:]]*$'
  -- Empty lists are valid. Reject malformed lists and cross-recipe snapshots.
  and case when jsonb_typeof(r.nutrition_calculation_meta #> '{cronometer_import,previous_record,ingredients}') = 'array'
    then not exists (
      select 1 from jsonb_array_elements(
        r.nutrition_calculation_meta #> '{cronometer_import,previous_record,ingredients}'
      ) item where item->>'recipe_id' is distinct from r.id::text
    )
    else false end;

-- A subsequent nutrition refresh (including a replay of the same payload)
-- must not silently erase the current method. Only guard explicit writes to
-- Cronometer metadata. Editors can replace or clear instructions normally.
create function private.preserve_recipe_instructions()
returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  new.instructions := old.instructions;
  return new;
end;
$$;
revoke all on function private.preserve_recipe_instructions() from public, anon, authenticated, service_role;

create trigger preserve_recipe_instructions
before update of nutrition_calculation_meta on public.recipes
for each row when (
  old.instructions ~ '[^[:space:]]'
  and coalesce(new.instructions, '') !~ '[^[:space:]]'
  and new.nutrition_calculation_meta #>> '{cronometer_import,source_id}' ~ '^[0-9]+$'
)
execute function private.preserve_recipe_instructions();

commit;
