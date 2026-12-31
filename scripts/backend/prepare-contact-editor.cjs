// Emit one targeted migration for environments missing both editor functions.
// No database connection. Submit the output as one transactional migration.
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const read = path => readFileSync(join(__dirname, path), 'utf8');

console.log(`do $preflight$
begin
  if to_regprocedure('public.edit_contact_details(uuid,timestamptz,jsonb)') is not null
    or to_regprocedure('private.edit_contact_details(uuid,timestamptz,jsonb)') is not null then
    raise exception 'Contact editor already or partially installed. Inspect before proceeding.';
  end if;
  if to_regprocedure('private.active_staff_session()') is null
    or to_regprocedure('private.staff_has_permission(uuid,text)') is null
    or to_regprocedure('private.staff_can_access_contact(uuid,uuid)') is null
    or to_regclass('public.contact_sms_preferences') is null then
    raise exception 'Contact editor prerequisites missing';
  end if;
end
$preflight$;`);
console.log(read('../../supabase/migrations/20261218124013_scoped_contact_details.sql'));
console.log(read('check-contact-editor.sql'));
console.log("notify pgrst, 'reload schema';");
