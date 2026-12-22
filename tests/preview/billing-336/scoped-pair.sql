-- Post-deployment TEST check only. No activation, staff write or impersonation.
begin read only;
do $checks$
declare
  subject_id constant uuid:='7e43a0e7-396f-4557-b307-bb379bf8fa46';
  targets constant uuid[]:=array['e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3']::uuid[];
begin
  if not private.billing_test_receipt_enabled()
     or not exists(select from private.billing_pair_grant_350 g join public.staff_access s on s.user_id=g.subject
          join auth.users u on u.id=s.user_id where u.id='7e43a0e7-396f-4557-b307-bb379bf8fa46' and u.email='rva-350-admin-a7d2e0b8-f558-46b0-8a17-1ca8e3869b51@example.invalid'
        and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false
        and u.phone is null and (u.banned_until is null or u.banned_until<=now())
        and u.raw_user_meta_data->>'first_name'='Synthetic' and u.raw_user_meta_data->>'last_name'='QA350'
        and u.raw_app_meta_data->>'qa_pair_350'='a7d2e0b8-f558-46b0-8a17-1ca8e3869b51'
          and g.expires_at<=g.granted_at+interval '24 hours' and s.status='suspended'
          and s.role='admin' and s.contact_scope='assigned' and s.onboarding_status='complete')
     or (select count(*) from public.contacts where assigned_to=subject_id)<>2
     or (select count(*) from public.contacts where assigned_to=subject_id and id=any(targets)
          and first_source='rva-350-pair-20261222' and phone is null and country='CA')<>2
     or exists(select from public.contacts where private.staff_can_access_contact(subject_id,id))
     or exists(select from public.staff_permission_catalog where private.staff_has_permission(subject_id,permission_key))
     or exists(select from public.staff_permission_overrides where user_id=subject_id and allowed)
     or exists(select from auth.sessions where user_id=subject_id)
     or exists(select from public.staff_agreements where staff_user_id=subject_id and (waived_at is not null or signed_at is not null))
    then raise exception 'TEST scope, idle grant or onboarding mismatch'; end if;
  if has_function_privilege('anon','public.billing_pair_review_350(uuid)','execute')
    or has_function_privilege('service_role','public.billing_pair_review_350(uuid)','execute')
    or not has_function_privilege('authenticated','public.billing_pair_review_350(uuid)','execute')
    or exists(select from unnest(array['anon','authenticated','service_role']) r
      cross join unnest(array['private.billing_pair_scope_350(uuid)','private.billing_pair_admin_350(uuid)',
        'private.billing_pair_plan_350(uuid,text)']) f where has_function_privilege(r,f,'execute'))
    or exists(select from unnest(array['anon','authenticated','service_role']) r
      cross join unnest(array['private.billing_pair_grant_350','private.billing_pair_audit_350']) t
      where has_table_privilege(r,t,'select,insert,delete,update,truncate'))
    then raise exception 'unexpected grants'; end if;
  if (select count(distinct contact) from private.billing_pair_audit_350
       where subject=subject_id and actor_uid=subject_id and action='review' and contact=any(targets)
         and evidence @> '{"visible_contacts":2,"authorized":true,"enrollment_created":false,"scope":"assigned","onboarding":"complete"}')<>2
    or (select count(*) from private.billing_pair_audit_350 where subject=subject_id and actor_uid is null and action='provision')<>1
    or (select count(*) from public.staff_access_audit where staff_user_id=subject_id and actor_user_id=subject_id
        and action='qa350_review')<2
    then raise exception 'missing audit events'; end if;
end
$checks$;
select 'verified' as isolated_pair, clock_timestamp() as observed_at;
commit;
