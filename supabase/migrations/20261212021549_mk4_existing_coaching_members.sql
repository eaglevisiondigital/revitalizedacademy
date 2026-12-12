-- Existing pre-enrollment coaching memberships have no activation. Only the
-- verified owner with both Client Files and migrated-client access qualifies.
-- Do not change enrollment, billing, staff permissions or other applications.
do $migration$
declare
  original text := pg_get_functiondef('private.mk4_intake(text,uuid,jsonb)'::regprocedure);
  prior text := 'if private.habit_member_access(cid) is not true then raise insufficient_privilege; end if;';
  updated text := $body$if private.habit_member_access(cid) is not true then
     -- Some isolated deployments predate the migrated client workspace.
     if to_regprocedure('private.client_migration_access(uuid)') is null or
        to_regprocedure('private.coaching_file_member_entitled(uuid)') is null
     then raise insufficient_privilege; end if;
     if not exists (
       select from public.client_access a
       join public.client_memberships m on m.id=a.membership_id and m.primary_contact_id=a.contact_id
       where a.contact_id=cid and a.user_id=actor and a.status='active'
         and not a.needs_onboarding_claim and m.status='active' and m.activation_id is null
         and not exists (select from public.journey_enrollment_activations j where j.contact_id=cid)
     ) or private.client_migration_access(cid) is not true
       or private.coaching_file_member_entitled(cid) is not true
     then raise insufficient_privilege; end if;
   end if;$body$;
begin
  if length(original)-length(replace(original,prior,'')) <> length(prior)
  then raise exception 'Check the deployed MK4 access predicate before changing it'; end if;
  execute replace(original,prior,updated);
end $migration$;
