-- Only for the TEST branch ferlxtisjxdvkjkgkqiy. Do not add to the application migration stream.
-- The public RPC stays SECURITY INVOKER. It still performs the actual update under RLS.
-- The helper writes one narrowly typed audit event for a verified change in this transaction.
set local lock_timeout='5s';
do $preflight$
declare
 actor constant uuid := 'e92a8634-93de-46e0-b474-f2e443449597';
 person constant uuid := '6930c8f7-160a-49ee-91a9-1e9f10706b77';
 original regprocedure := 'public.update_team_calendar_item(text,uuid,text,text)'::regprocedure;
begin
 if not exists(select from pg_proc where oid=original and not prosecdef and md5(prosrc)='205a63baaef27455138e265adfbab6ec')
   or not has_function_privilege('authenticated',original,'execute')
   or has_table_privilege('authenticated','public.contact_activity','insert')
   or (select count(*) from supabase_migrations.schema_migrations where (version,name) in
     (('20261228094133','test_elle_coach_schedule'),('20261228100717','test_elle_coach_calendar_hold')))<>2
   or (select count(*) from pg_trigger where tgname in ('elle28_qa_mail_insert','elle28_qa_mail_update','elle28_qa_push_insert')
       and tgfoid=to_regprocedure('private.elle28_isolate_qa_jobs()') and tgenabled in ('O','A'))<>3
   or not exists(select from public.contacts where id=person and email='client31-round31ready-coaching-member@example.invalid')
   or not exists(select from auth.users where id=actor and email='client31-round31ready-coach@example.invalid')
   or not private.can_schedule(actor) or not private.staff_can_access_contact(actor,person)
   then raise exception 'Unexpected TEST state, no change made'; end if;
end $preflight$;

create function private.elle28_cancellation_audit(kind text, item uuid, note text)
returns void language plpgsql security definer set search_path=pg_catalog as $audit$
declare
 actor uuid := auth.uid();
 person constant uuid := '6930c8f7-160a-49ee-91a9-1e9f10706b77';
 appointment_label text;
begin
 if actor is distinct from 'e92a8634-93de-46e0-b474-f2e443449597'::uuid
   or private.active_staff_session() is not true or private.can_schedule(actor) is not true
   or private.staff_can_access_contact(actor,person) is not true
   or not exists(select from auth.users u join public.staff_access s on s.user_id=u.id
     where u.id=actor and u.email='client31-round31ready-coach@example.invalid'
       and s.role='coach' and s.status='active' and s.onboarding_status='complete' and s.contact_scope='assigned')
   or not exists(select from public.client_coach_assignments a join public.contacts c on c.id=a.contact_id
     where a.coach_user_id=actor and a.status='active' and a.contact_id=person
       and c.email='client31-round31ready-coaching-member@example.invalid')
   or length(note)>1000 then raise insufficient_privilege; end if;
 if kind='coaching_session' and private.staff_has_permission(actor,'coaching.manage') is true then
   select 'coaching_session' into appointment_label from public.coaching_sessions c
     where c.id=item and c.coach_user_id=actor and c.contact_id=person and c.created_by=actor
     and c.status='cancelled' and c.appointment_id is null and c.xmin=pg_current_xact_id()::text::xid;
 elsif kind='journey_appointment' and private.staff_has_permission(actor,'crm.manage') is true then
   select j.appointment_type into appointment_label from public.journey_appointments j
     where j.id=item and j.assigned_to=actor and j.contact_id=person and j.created_by=actor
       and j.status='cancelled' and j.appointment_type='consultation' and j.provider='team_calendar'
       and j.journey_id is null and j.journey_step_id is null and j.xmin=pg_current_xact_id()::text::xid;
 end if;
 if appointment_label is null or exists(select from public.contact_activity a where a.contact_id=person
     and a.activity_type='schedule_status_updated' and a.metadata->>'item_id'=item::text
     and a.metadata->>'item_type'=kind and a.metadata->>'status'='cancelled')
 then raise insufficient_privilege; end if;
 insert into public.contact_activity(contact_id,activity_type,title,detail,actor_user_id,metadata)
 values(person,'schedule_status_updated','Schedule status updated',
    coalesce(nullif(btrim(note),''),initcap(replace(appointment_label,'_',' '))||' → Cancelled'),
    actor,jsonb_build_object('item_type',kind,'item_id',item,'status','cancelled'));
end $audit$;
revoke all on function private.elle28_cancellation_audit(text,uuid,text) from public,anon,service_role;
grant execute on function private.elle28_cancellation_audit(text,uuid,text) to authenticated;

-- Preserve the installed signature, config, owner, grants and every unrelated operation.
do $patch$
declare
 original regprocedure := 'public.update_team_calendar_item(text,uuid,text,text)'::regprocedure;
 def text := pg_get_functiondef(original);
 mark text := '  insert into public.contact_activity(';
 match_row text := 'where id=p_item_id';
 scheduled_only text := $filter$where id=p_item_id and (
       p_status is distinct from 'cancelled' or auth.uid() is distinct from 'e92a8634-93de-46e0-b474-f2e443449597'::uuid
       or contact_id is distinct from '6930c8f7-160a-49ee-91a9-1e9f10706b77'::uuid or status='scheduled')$filter$;
 extra text := $branch$  if p_status='cancelled' and v_contact_id='6930c8f7-160a-49ee-91a9-1e9f10706b77'::uuid
    and auth.uid()='e92a8634-93de-46e0-b474-f2e443449597'::uuid then
    perform private.elle28_cancellation_audit(p_item_type,p_item_id,p_reason);
    return;
  end if;

$branch$;
begin
 if array_length(string_to_array(def,mark),1)<>2 or array_length(string_to_array(def,match_row),1)<>3 then raise exception 'Unrecognized status procedure'; end if;
 execute replace(replace(def,mark,extra||mark),match_row,scheduled_only);
 if (select prosecdef from pg_proc where oid=original)
   or has_table_privilege('authenticated','public.contact_activity','insert')
   or has_function_privilege('anon','private.elle28_cancellation_audit(text,uuid,text)','execute')
   or has_function_privilege('service_role','private.elle28_cancellation_audit(text,uuid,text)','execute')
 then raise exception 'Unintended privilege change'; end if;
end $patch$;
