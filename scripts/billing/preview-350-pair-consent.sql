-- Manual #350 TEST installation. Run with preview-350-pair-checkout.sql in
-- one transaction. Never add this file to the production migration chain.
begin;
set local search_path='';
set local lock_timeout='4s';
do $scope$
begin
  if private.billing_test_receipt_enabled() is not true or current_database()<>'postgres'
    or not exists(select from cron.job where jobname='rva-350-managed-due' and not active)
    or exists(select from cron.job where jobname='rva-350-managed-due' and active)
  then raise exception 'Isolated TEST configuration required'; end if;
end $scope$;

-- A rehearsal is tied to an unsigned, nonpayable QA document. The two
-- personal records each require a distinct matching primary acceptance.
create table private.ca350_checkout_consents (
  agreement_id uuid primary key,
  payer_id uuid not null,
  contact_id uuid not null,
  activation_id uuid unique not null,
  membership_id uuid unique not null,
  acceptance_id uuid unique,
  rendered_hash text not null check(rendered_hash ~ '^[0-9a-f]{64}$'),
  election text not null,
  amount_cents integer not null,
  monthly_cents integer not null check(monthly_cents=9900),
  next_due_months integer not null,
  version text not null check(version='ca350-consent-v1'),
  payment_consent boolean not null check(payment_consent),
  saved_method_consent boolean not null check(saved_method_consent),
  rehearsal boolean not null check(rehearsal=(acceptance_id is null)),
  recorded_at timestamptz not null default clock_timestamp(),
  check((election='monthly' and amount_cents=9900 and next_due_months=1)
     or (election='prepaid' and amount_cents=26700 and next_due_months=3))
);
alter table private.ca350_checkout_consents enable row level security;
revoke all on private.ca350_checkout_consents from public,anon,authenticated,service_role;

-- Hash the entire issued identity, schedule, rendered document and version
-- together. No contact-wide permission or caller-selected membership.
create function private.ca350_targets()
returns table(payer uuid,contact uuid,activation uuid,membership uuid,agreement uuid,
  rendered_hash text,election text,rehearsal boolean,email text,acceptance uuid,signed_ok boolean,pending boolean)
language sql stable security definer set search_path='' as $targets$
  with pins(binding, choice, practice) as (values
    ('26c750b8f1449263d0fe84e0dd44289af9538e04c018a55167fccf745bd2436c', 'prepaid', false),
    ('0122a35628301f8709ff2415654dbb25a175e810411d946f538ea99157595d1b', 'monthly', true),
    ('7744d81a2f91001f1ebcbe2124fba84bcc04e6b5d370a06cb5bbf6e3a1bff468', 'prepaid', true),
    ('a653012ac409af866ccf51fa7cf5eda5893ae3d5fd16c05e49db96353cc9e97a', 'monthly', false)
  )
  select u.id as payer, c.id as contact, a.id as activation, m.id as membership, g.id as agreement,
    g.rendered_content_hash::text as rendered_hash, pins.choice as election, pins.practice as rehearsal,
    lower(u.email) as email, sig.id as acceptance,
    coalesce(not pins.practice and g.status='signed' and g.signed_at is not null
      and a.agreement_status='signed' and a.agreement_signed_at is not null
      and private.agreement_signatures_satisfied(g) and sig.id is not null,false) as signed_ok,
    (a.payment_status='pending' and a.paid_at is null and a.payment_waived_at is null
      and m.status='pending' and g.declined_at is null and g.waived_at is null) as pending
  from public.client_agreements g
  join public.agreement_templates t on t.id=g.agreement_template_id and t.version=g.template_version
  join public.journey_enrollment_activations a on a.id=g.activation_id and a.contact_id=g.contact_id
  join public.client_memberships m on m.id=g.membership_id and m.activation_id=a.id and m.primary_contact_id=g.contact_id
  join public.contacts c on c.id=g.contact_id
  join public.client_access ca on ca.contact_id=c.id and not ca.needs_onboarding_claim
  join public.profiles p on p.user_id=ca.user_id and p.contact_id=c.id
  join auth.users u on u.id=ca.user_id and lower(u.email)=lower(c.email)
  join pins on pins.choice=a.metadata->>'ca350_election'
    and pins.binding=encode(sha256(convert_to(concat_ws('|',u.id,c.id,a.id,m.id,g.id,
      g.rendered_content_hash,g.template_version,lower(u.email),c.first_name,c.last_name,
      a.metadata->>'ca350_election'),'UTF8')),'hex')
  left join public.agreement_acceptances sig on sig.client_agreement_id=g.id
    and sig.contact_id=c.id and sig.signed_by_user_id=u.id and sig.signed_at is not null
    and sig.signer_role='primary_client' and sig.signature_type='typed' and sig.accepted_terms
    and sig.content_hash=g.rendered_content_hash and lower(trim(sig.signer_email))=lower(u.email)
    and sig.signer_name=trim(c.first_name||' '||c.last_name)
  where private.billing_test_receipt_enabled() is true
    and ca.status in ('onboarding','active') and u.email_confirmed_at is not null
    and u.deleted_at is null and not u.is_anonymous and (u.banned_until is null or u.banned_until<=now())
    and not exists(select from public.staff_access where user_id=u.id)
    and t.status='published' and t.requires_signature and t.version='CA-3M-TEST-20261222.1'
    and t.content_hash='4501cc2a2c49996734a10e751d0e8cbc6b5f0b5080e63108179036749bcb5639'
    and encode(sha256(convert_to(t.content_text,'UTF8')),'hex')=t.content_hash
    and g.content_hash=t.content_hash and g.required_client_signatures=1
    and g.waived_at is null and g.declined_at is null
    and encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex')=g.rendered_content_hash
    and a.plan_code='holistic_foundations_3_month' and m.plan_code=a.plan_code and m.plan_price_id=a.plan_price_id
    and a.program_code='holistic-foundations' and m.program_code=a.program_code
    and a.currency='CAD' and m.currency=a.currency and a.market_code='CA' and m.market_code=a.market_code
    and a.merchant_route='CA_NMI' and m.merchant_route=a.merchant_route
    and a.billing_cadence='monthly' and m.billing_cadence=a.billing_cadence
    and a.post_commitment_behavior='continues_month_to_month' and m.post_commitment_behavior=a.post_commitment_behavior
    and a.amount_cents=9900 and m.amount_cents=a.amount_cents and a.commitment_months=3 and m.commitment_months=3
    and m.minimum_contract_amount_cents=26700 and a.minimum_contract_amount_cents=26700
    and case when pins.practice then
      u.raw_app_meta_data->>'qa_ca350'=c.id::text and lower(u.email) like '%@example.invalid'
      and g.status in ('sent','viewed') and g.signed_at is null and a.agreement_signed_at is null
      and not exists(select from public.agreement_acceptances where client_agreement_id=g.id)
    else
      lower(u.email) not like '%@example.invalid' and not (u.raw_app_meta_data ? 'qa_ca350')
      and a.metadata->>'good_faith_credit_cents'='9900'
      and a.metadata->>'enrollment_initial_cents'=case pins.choice when 'monthly' then '9900' else '26700' end
      and a.metadata->>'next_due_months'=case pins.choice when 'monthly' then '1' else '3' end
    end
$targets$;
revoke all on function private.ca350_targets() from public,anon,authenticated,service_role;

create function private.ca350_payer(p_user uuid,p_contact uuid,p_activation uuid,p_membership uuid,p_option text default null)
returns boolean language sql stable security definer set search_path='' as $payer$
  select count(*)=2 and count(distinct t.activation)=2 and count(distinct t.membership)=2
    and count(distinct t.agreement)=2 and count(distinct t.acceptance)=2 and count(distinct t.election)=2
    and bool_or(t.activation=p_activation and t.membership=p_membership and (p_option is null or t.election=p_option))
  from private.ca350_targets() t
  where t.payer=p_user and t.contact=p_contact and t.signed_ok and not t.rehearsal
$payer$;
revoke all on function private.ca350_payer(uuid,uuid,uuid,uuid,text) from public,anon,authenticated,service_role;

create function private.ca350_consent_ok(p_user uuid,p_agreement uuid,p_option text)
returns boolean language sql stable security definer set search_path='' as $consent$
  select exists(
    select from private.ca350_targets() t join private.ca350_checkout_consents c
      on c.agreement_id=t.agreement and c.payer_id=t.payer and c.contact_id=t.contact
      and c.membership_id=t.membership and c.activation_id=t.activation
      and c.rendered_hash=t.rendered_hash and c.acceptance_id=t.acceptance and c.election=t.election
    where t.agreement=p_agreement and t.payer=p_user and t.election=p_option
      and t.signed_ok and t.pending and not t.rehearsal and not c.rehearsal
      and c.payment_consent and c.saved_method_consent and c.version='ca350-consent-v1'
      and private.ca350_payer(t.payer,t.contact,t.activation,t.membership,t.election) is true
  )
$consent$;
revoke all on function private.ca350_consent_ok(uuid,uuid,text) from public,anon,authenticated,service_role;

-- Actor fields come from the server's verified Auth session, never the form.
-- No signature, request, permit, payment or vault write is possible here.
create function public.billing_test_consent_350(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $entry$
declare
  target record;
  quote jsonb;
  saved boolean;
  input jsonb := p_data - 'actor_id' - 'actor_email';
begin
  if p_action is null or p_action not in ('context','confirm') or private.billing_test_receipt_enabled() is not true
    then raise exception 'request_not_available' using errcode='42501'; end if;
  select t.* into target from private.ca350_targets() t
    where t.payer=(p_data->>'actor_id')::uuid and t.email=lower(p_data->>'actor_email')
      and t.agreement=(p_data->>'agreement_id')::uuid and t.pending and
      (t.rehearsal or (t.signed_ok and private.ca350_payer(t.payer,t.contact,t.activation,t.membership,t.election) is true));
  if not found then raise exception 'request_not_available' using errcode='42501'; end if;
  quote:=jsonb_build_object('agreement_id',target.agreement,'rendered_hash',target.rendered_hash,
    'version','ca350-consent-v1','option',target.election,'monthly_cents',9900,
    'amount_cents',case target.election when 'monthly' then 9900 else 26700 end,
    'next_due_months',case target.election when 'monthly' then 1 else 3 end);
  if p_action='context' then
    if input is distinct from jsonb_build_object('agreement_id',target.agreement)
      then raise exception 'request_not_available' using errcode='42501'; end if;
  else
    if input is distinct from (quote||jsonb_build_object('payment_consent',true,'saved_method_consent',true))
      then raise exception 'request_not_available' using errcode='42501'; end if;
    insert into private.ca350_checkout_consents(agreement_id,payer_id,contact_id,activation_id,membership_id,
      acceptance_id,rendered_hash,election,amount_cents,monthly_cents,next_due_months,version,
      payment_consent,saved_method_consent,rehearsal)
    values(target.agreement,target.payer,target.contact,target.activation,target.membership,
      target.acceptance,target.rendered_hash,target.election,(quote->>'amount_cents')::integer,
      9900,(quote->>'next_due_months')::integer,quote->>'version',true,true,target.rehearsal)
    on conflict(agreement_id) do nothing;
  end if;
  select exists(select from private.ca350_checkout_consents c
    where c.agreement_id=target.agreement and c.contact_id=target.contact and c.payer_id=target.payer
      and c.activation_id=target.activation and c.membership_id=target.membership
      and c.acceptance_id is not distinct from target.acceptance and c.rehearsal=target.rehearsal
      and c.election=target.election and c.rendered_hash=target.rendered_hash
      and c.version=quote->>'version' and c.payment_consent and c.saved_method_consent) into saved;
  if p_action='confirm' and not saved then raise exception 'request_not_available' using errcode='42501'; end if;
  return quote||jsonb_build_object('ready',true,'recorded',saved,'rehearsal',target.rehearsal);
end $entry$;
revoke all on function public.billing_test_consent_350(text,jsonb) from public,anon,authenticated;
grant execute on function public.billing_test_consent_350(text,jsonb) to service_role;

do $verify$
begin
  if (select count(*) from private.ca350_targets())<>4 or
     (select count(*) from private.ca350_targets() where rehearsal)<>2
  then raise exception 'Expected exactly two issued and two practice documents'; end if;
end $verify$;
commit;
