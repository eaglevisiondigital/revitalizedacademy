-- Preview review SQL. Change only the existing assignment notification copy.
begin;

do $copy$
declare
  target regprocedure := to_regprocedure('public.staff_assign_existing_affiliate_contact(uuid,uuid)');
  definition text := pg_get_functiondef(target);
begin
  if definition is null
    or regexp_count(definition, '''New affiliate lead assigned''') <> 2
    or regexp_count(definition, 'Sign in to Affiliate Office to view it[.]') <> 1
    or regexp_count(definition, 'Open your Affiliate Office:') <> 1 then
    raise exception 'Review the current assignment notification copy before applying this change';
  end if;

  definition := replace(definition, '''New affiliate lead assigned''', '''New Health Advocate lead assigned''');
  definition := replace(definition, 'Sign in to Affiliate Office to view it.', 'Sign in to the Health Advocate Office to view it.');
  definition := replace(definition, 'Open your Affiliate Office:', 'Open your Health Advocate Office:');
  execute definition;
end;
$copy$;

commit;
