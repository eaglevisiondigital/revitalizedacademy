-- Requires the managed Advocate Office schema. There is deliberately no backfill:
-- existing contacts must go through staff_assign_existing_affiliate_contact.
begin;

create function private.sync_new_staff_advocate_lead()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := auth.uid();
begin
  -- A source label alone cannot authorize Office access. Only a signed-in staff
  -- creation for the same active staff + advocate identity is eligible.
  if actor is null or auth.jwt()->>'role' is distinct from 'authenticated'
    or private.active_staff_session() is not true
    or private.staff_has_permission(actor, 'crm.manage') is not true
    or not exists (
      select 1 from auth.sessions s where s.user_id=actor
        and s.id::text=auth.jwt()->>'session_id' and (s.not_after is null or s.not_after>now())
    )
    or not exists (
      select 1 from public.staff_access s
      where s.user_id=new.assigned_to and s.status='active'
        and s.onboarding_status in ('complete','waived') and s.contact_scope<>'none'
    )
    or private.affiliate_referral_authority(new.assigned_to) is not true
  then return new; end if;

  -- Use the Office intake lock and its existing 'manual' projection. Never
  -- rewrite first attribution, grant staff permissions or create a conversion.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('affiliate-owner:'||new.id::text,0));
  insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface)
    values(new.id,new.assigned_to,'manual') on conflict (contact_id) do nothing;
  return new;
end;
$$;
revoke all on function private.sync_new_staff_advocate_lead() from public,anon,authenticated,service_role;

create trigger sync_new_staff_advocate_lead
after insert on public.contacts for each row
when (new.record_kind='crm' and new.assigned_to is not null
  and new.lifecycle_stage in ('lead','assessment_lead','webinar_lead')
  and new.first_source in ('manual_referral','manual_phone','manual_event',
                           'manual_social','manual_staff_entry','team_calendar'))
execute function private.sync_new_staff_advocate_lead();

-- The existing read and write RPCs both call this gate. An owner role alone is
-- insufficient. Preserve the two pre-authorized identity slots and CRM scope.
create or replace function private.can_assign_affiliate_contact(p_actor uuid)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from private.affiliate_assignment_approvers a
    join public.staff_access s on s.user_id=a.user_id
    join auth.users u on u.id=a.user_id
    join auth.sessions sess on sess.user_id=a.user_id
    where a.owner_slot in ('justyn_oliver','elle') and a.user_id=p_actor
      and p_actor=auth.uid() and auth.jwt()->>'role'='authenticated'
      and sess.id::text=auth.jwt()->>'session_id' and (sess.not_after is null or sess.not_after>now())
      and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until<=now())
      and (auth.jwt()->>'aal'='aal2' or (auth.jwt()->>'aal'='aal1' and not exists (
        select 1 from auth.mfa_factors f where f.user_id=p_actor and f.status='verified'
      )))
      and s.role='owner' and s.status='active' and s.onboarding_status in ('complete','waived')
      and private.staff_has_permission(p_actor,'crm.manage') is true
  );
$$;
revoke all on function private.can_assign_affiliate_contact(uuid) from public,anon,authenticated,service_role;
commit;
