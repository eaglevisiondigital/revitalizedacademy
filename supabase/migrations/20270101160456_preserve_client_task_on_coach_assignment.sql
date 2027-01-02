-- Client-facing Work Desk tasks must remain addressed to the client.
-- Narrow the existing trigger update without replacing unrelated hosted logic.
do $migration$
declare
  original text := pg_get_functiondef('private.sync_primary_coach_assignment()'::regprocedure);
  marker text := $match$update public.follow_up_tasks
  set assigned_to=NEW.assigned_coach_id
  where contact_id=NEW.primary_contact_id
    and status='open'
    and assigned_to is null;$match$;
begin
  if array_length(string_to_array(original, marker), 1) <> 2 then
    raise exception 'Review changed coach assignment function before migration';
  end if;
  execute replace(original, marker, replace(marker, 'and assigned_to is null;',
    'and assigned_to is null and task_type is distinct from ''desk_client'';'));
end
$migration$;
