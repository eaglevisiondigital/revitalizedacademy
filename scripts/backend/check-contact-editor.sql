-- Read-only release check. Run before publishing the staff contact editor.
do $check$
declare
  editor regprocedure;
  schema_name text;
begin
  foreach schema_name in array array['public','private'] loop
    editor := to_regprocedure(schema_name || '.edit_contact_details(uuid,timestamptz,jsonb)');
    if editor is null then
      raise exception 'Missing %.edit_contact_details. Check scoped_contact_details migration.', schema_name;
    end if;
    if not has_schema_privilege('authenticated', schema_name, 'usage')
       or not has_function_privilege('authenticated', editor, 'execute')
       or has_function_privilege('anon', editor, 'execute')
       or has_function_privilege('service_role', editor, 'execute')
       or not exists (select from pg_proc where oid=editor
          and proargnames=array['p_contact','p_version','p_changes']
          and prorettype='uuid'::regtype and prosecdef=(schema_name='private')) then
      raise exception 'Unexpected %.edit_contact_details contract or privileges', schema_name;
    end if;
  end loop;
end
$check$;
