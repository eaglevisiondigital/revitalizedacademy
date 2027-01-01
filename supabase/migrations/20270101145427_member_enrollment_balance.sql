-- The separately published Account shell loads billing independently of
-- onboarding. Read only the authenticated member's current enrollment.
begin;
create function private.my_enrollment_balance()
returns jsonb language sql stable security definer set search_path='' as $$
  select private.enrollment_payment_summary(a)->'payment_summary'
    from public.client_access c
    join public.profiles p on p.user_id=c.user_id and p.contact_id=c.contact_id
    join public.client_memberships m on m.id=c.membership_id and m.primary_contact_id=c.contact_id
    join public.journey_enrollment_activations a on a.id=m.activation_id and a.contact_id=c.contact_id
    where c.user_id=(select auth.uid()) and not c.needs_onboarding_claim
      and c.status in ('active','ready','onboarding','payment_suspended')
      and private.enrollment_identity_issue(a) is null
      and not exists(select from public.staff_access s where s.user_id=c.user_id)
$$;
create function public.my_enrollment_balance()
returns jsonb language sql stable security invoker set search_path='' as $$
  select private.my_enrollment_balance()
$$;
revoke all on function private.my_enrollment_balance(),public.my_enrollment_balance()
  from public,anon,authenticated,service_role;
grant execute on function private.my_enrollment_balance(),public.my_enrollment_balance() to authenticated;
commit;
