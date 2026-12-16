begin;
-- Member Home and guided intake both ask this function for the next section.
-- Keep the deployed profile access checks, answer keys, and save contract.
do $migration$
declare
  definition text := pg_get_functiondef('private.review_member_profile(text,uuid,jsonb)'::regprocedure);
  previous_order constant text := $old$(4,'Discovery Profile','discovery',1,63),(5,'Health Diagnostic','rating',1,12),(6,'Health Diagnostic','health',2,133)$old$;
  previous_flag constant text := $old$'profile_complete',profile->>'completed' is not null,$old$;
begin
  if strpos(definition, previous_order) = 0 or strpos(definition, previous_flag) = 0 then
    raise exception 'Reconcile the changed MK4 profile summary before updating section order';
  end if;
  definition := replace(definition, previous_order,
    $new$(4,'Health Diagnostic','rating',1,12),(5,'Health Diagnostic','health',2,133),(6,'Discovery Profile','discovery',1,63)$new$);
  -- A historical completion marker cannot hide missing Basic Info.
  definition := replace(definition, previous_flag,
    $new$'profile_complete',profile->>'completed' is not null and missing_section is null,$new$);
  execute definition;
end
$migration$;
commit;
