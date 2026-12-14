begin;

-- The person drawer only needs a status. Retain MK4's staff-session, private
-- health and assigned-contact checks and keep the answers out of the response.
create function public.staff_intake_status(target uuid)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
  profile jsonb;
begin
  if target is null then raise insufficient_privilege; end if;
  -- Some installations do not have the separate MK4 release. Never infer
  -- "not started" from a missing release, missing access or a failed read.
  if to_regprocedure('public.mk4_intake(text,uuid,jsonb)') is null then
    raise exception 'Intake unavailable' using errcode='55000';
  end if;
  profile := public.mk4_intake('read',target,'{}'::jsonb);
  return jsonb_build_object('revision',profile->'revision','completed',profile->'completed');
end $$;
revoke all on function public.staff_intake_status(uuid) from public,anon,service_role;
grant execute on function public.staff_intake_status(uuid) to authenticated;
commit;
