-- TEST-only rollback proof. Load fixtures.sql and the account invitation
-- migration inside BEGIN, run this file, then ROLLBACK. No external transport.
create temporary table simulated_account_mailbox(
  id uuid primary key default gen_random_uuid(), job uuid unique not null, received_at timestamptz default clock_timestamp(),
  recipient text not null check(recipient like 'test-member-%@example.invalid'),
  subject text not null check(subject='Set up your ReVitalized Academy account'),
  body text not null check(body like 'Your agreement is already signed.%#enroll=%')
) on commit drop;
create function pg_temp.prove_signed_account_invitation(f jsonb) returns jsonb language plpgsql as $proof$
declare
  staff uuid:=(f->>'staff_id')::uuid; member uuid:=(f->>'member_id')::uuid;
  client uuid:=(f->>'contact_id')::uuid; activation uuid:=(f->>'activation_id')::uuid;
  agreement uuid:=(f->>'agreement_id')::uuid; recipient text:=f->>'email'; delivery jsonb;
  staff_mail text; signed_copy jsonb; acceptance jsonb; token text; digest text; proof uuid; job uuid;
begin
  if (select provider_mode from private.payment_configuration where singleton) is distinct from 'sandbox'
    or recipient is distinct from 'test-member-'||member::text||'@example.invalid'
    then raise exception 'Synthetic TEST only'; end if;
  select email into strict staff_mail from auth.users where id=staff and email like 'test-staff-%@example.invalid';
  select to_jsonb(g),to_jsonb(s) into strict signed_copy,acceptance from public.client_agreements g
    join public.agreement_acceptances s on s.client_agreement_id=g.id and s.signed_by_user_id=member
    where g.id=agreement and g.status='signed' and g.contact_id=client and g.activation_id=activation;
  perform pg_temp.as_test_user(staff,staff_mail);
  begin
    perform public.issue_signed_account_invitation(client,activation,recipient);
    raise exception 'Already claimed account accepted';
  exception when raise_exception then if sqlerrm not like 'Review the signed%' then raise; end if; end;
  update public.client_access set needs_onboarding_claim=true where contact_id=client and user_id=member;
  if not found then raise exception 'Missing synthetic account'; end if;
  perform pg_temp.as_test_user(member,recipient);
  begin
    perform public.issue_signed_account_invitation(client,activation,recipient);
    raise exception 'Member could issue invitation';
  exception when insufficient_privilege then null; end;
  perform pg_temp.as_test_user(staff,staff_mail);
  if public.issue_signed_account_invitation(client,activation,recipient) is distinct from agreement
    then raise exception 'Invitation returned wrong agreement'; end if;
  begin
    perform public.issue_signed_account_invitation(client,activation,recipient);
    raise exception 'Duplicate issuance accepted';
  exception when raise_exception then if sqlerrm not like 'An account invitation%' then raise; end if; end;
  delivery:=public.claim_production_agreement_delivery(staff,agreement);
  job:=(delivery->>'id')::uuid;
  token:=substring(delivery->>'body' from '#enroll=([a-f0-9]{64})');
  digest:=encode(extensions.digest(token,'sha256'),'hex');
  if (delivery->>'account_setup')::boolean is not true or delivery->>'recipient' is distinct from recipient or token is null
    or public.signed_account_signup_available(digest,recipient) then raise exception 'Bad pre-delivery state'; end if;
  insert into simulated_account_mailbox(job,recipient,subject,body)
    values(job,recipient,delivery->>'subject',delivery->>'body') returning id into proof;
  perform public.finish_production_agreement_delivery(staff,job,'simulated:'||proof);
  if not public.signed_account_signup_available(digest,recipient)
    or public.signed_account_signup_available(digest,'other@example.invalid')
    or not exists(select from public.notification_delivery_jobs d where d.id=job and d.status='sent'
      and d.provider_message_id='simulated:'||proof::text and d.attempt_count=1 and d.body not like '%#enroll=%')
    then raise exception 'Missing acceptance or redaction'; end if;
  begin
    perform public.claim_onboarding_enrollment(token);
    raise exception 'Wrong identity allowed';
  exception when insufficient_privilege then null; end;
  perform pg_temp.as_test_user(member,recipient);
  update auth.users set email_confirmed_at=null where id=member and email=recipient;
  begin
    perform public.claim_onboarding_enrollment(token);
    raise exception 'Unverified identity allowed';
  exception when insufficient_privilege then null; end;
  update auth.users set email_confirmed_at=now() where id=member and email=recipient;
  if public.claim_onboarding_enrollment(token) is distinct from activation then raise exception 'Wrong claimed activation'; end if;
  if public.signed_account_signup_available(digest,recipient) then raise exception 'Claim did not consume the invitation'; end if;
  begin
    perform public.claim_onboarding_enrollment(token);
    raise exception 'Replay allowed';
  exception when insufficient_privilege then null; end;
  if (select to_jsonb(g) from public.client_agreements g where g.id=agreement) is distinct from signed_copy
    or (select to_jsonb(s) from public.agreement_acceptances s where s.id=(f->>'accepted_id')::uuid) is distinct from acceptance
    or not exists(select from public.client_access where contact_id=client and user_id=member and not needs_onboarding_claim)
    or not exists(select from public.journey_enrollment_activations where id=activation and agreement_status='signed'
      and access_status='pending' and payment_status='pending')
    or public.member_paid_access_allowed() then raise exception 'Agreement changed or payment gate bypassed'; end if;
  perform pg_temp.as_test_user(null,null);
  return jsonb_build_object('dispatcher','client-lifecycle-delivery','simulated',true,
    'messages',(select count(*) from simulated_account_mailbox),'received_at',(select max(received_at) from simulated_account_mailbox),
    'exact_receipt',true,'private_body_redacted',true,'wrong_identity_denied',true,'unverified_denied',true,
    'claim_once',true,'signature_unchanged',true,'payment_required',true);
end $proof$;
select pg_temp.prove_signed_account_invitation(pg_temp.signed_enrollment('holistic_foundations_3_month','CA'));
