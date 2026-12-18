-- $1 is the confirmed Owner login. Read-only. No session impersonation.
with owner_login as (
  select u.id, p.contact_id, u.email
  from auth.users u
  join public.staff_access s on s.user_id=u.id and s.role='owner' and s.status='active'
  join public.profiles p on p.user_id=u.id
  join public.contacts c on c.id=p.contact_id and c.record_kind='staff'
  join private.affiliate_memberships am on am.user_id=u.id and am.contact_id=c.id
    and am.status='active' and am.revoked_at is null
  where lower(u.email)=lower($1) and u.email_confirmed_at is not null
), candidate as (
  -- Locate the reported record by name and local commitment date only.
  -- This is not a test of identity or authorization.
  select ca.user_id, c.id contact_id, ca.status, ca.needs_onboarding_claim,
    m.status membership, m.commitment_ends_at, m.ends_at, a.access_status,
    private.enrollment_gates_complete(a) gates_complete, g.status document,
    u.email_confirmed_at is not null confirmed,
    lower(u.email)=lower(c.email) login_matches_crm,
    exists(select from public.profiles p where p.user_id=u.id and p.contact_id=c.id) profile_matches,
    exists(select from private.affiliate_memberships am where am.user_id=u.id
      and am.status='active' and am.revoked_at is null) has_advocate_membership
  from public.contacts c
  join public.client_memberships m on m.primary_contact_id=c.id
  join public.client_access ca on ca.membership_id=m.id and ca.contact_id=c.id
  join auth.users u on u.id=ca.user_id
  join public.journey_enrollment_activations a on a.id=m.activation_id and a.contact_id=c.id
  join public.client_agreements g on g.activation_id=a.id and g.membership_id=m.id and g.contact_id=c.id
  where c.record_kind='crm' and lower(c.first_name) in ('dave','david') and lower(c.last_name)='fowler'
    and (m.commitment_ends_at at time zone 'America/Chicago')::date=date '2027-03-08'
)
select now() at time zone 'UTC' checked_utc,
  (select count(*) from public.client_access ca where ca.user_id=o.id) owner_access_rows,
  (select count(*) from public.client_agreements g where g.contact_id=o.contact_id) owner_contact_documents,
  (select count(*) from private.agreement_signer_invitations i where i.redeemed_by=o.id) owner_redeemed_invitations,
  (select count(*) from public.agreement_acceptances aa where aa.signed_by_user_id=o.id
    and aa.signer_role='secondary_client') owner_secondary_acceptances,
  c.user_id=o.id same_login, c.contact_id=o.contact_id same_contact,
  c.confirmed, c.login_matches_crm, c.profile_matches, c.has_advocate_membership,
  c.status access, c.needs_onboarding_claim, c.membership, c.access_status activation,
  c.gates_complete, c.document, c.commitment_ends_at at time zone 'America/Chicago' commitment_central,
  c.ends_at is null no_explicit_end
from owner_login o cross join candidate c
where (select count(*) from owner_login)=1 and (select count(*) from candidate)=1;
