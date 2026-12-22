-- Read-only TEST 350 inspection after assignment and before either signer acts.
-- No sessions, fabricated claims, delivery jobs, payer actions or payment operations.
begin read only;
do $proof$
declare
  actor constant uuid:='7e43a0e7-396f-4557-b307-bb379bf8fa46';
  revision constant uuid:='5b581f7a-dcae-475c-a93f-9dc38a27c7f7';
begin
 if not private.billing_test_receipt_enabled()
    or not exists(select from public.program_catalog where program_code='holistic-foundations' and active
       and default_commitment_months=3 and metadata @> '{"staging_synthetic":true,"good_faith_deposit_cents":9900}')
    or not exists(select from public.agreement_templates where id=revision and status='published'
       and version='CA-3M-TEST-20261222.1' and content_hash='4501cc2a2c49996734a10e751d0e8cbc6b5f0b5080e63108179036749bcb5639'
       and content_hash=encode(sha256(convert_to(content_text,'UTF8')),'hex'))
    or exists(select from public.program_agreement_requirements where agreement_template_id=revision)
    or exists(select from public.client_agreements where agreement_template_id=revision
       and contact_id not in (select contact_id from private.ca350_map))
    or (select count(*) from private.ca350_map where template_id=revision)<>2
    or exists(select from unnest(array['anon','authenticated','service_role']) r
       where has_table_privilege(r,'private.ca350_map','SELECT,INSERT,UPDATE,DELETE,TRUNCATE'))
    or (select count(*) from pg_policies where schemaname='public' and policyname in
       ('ca350_restricted_library','ca350_restricted_agreements') and permissive='RESTRICTIVE')<>2
    then raise exception 'Release scope changed'; end if;
 if not exists(select from private.billing_pair_grant_350 g join public.staff_access s on s.user_id=g.subject
        where g.subject=actor and s.status='suspended' and s.contact_scope='assigned'
           and g.expires_at='2026-12-23 22:26:19.280305+00')
    or exists(select from public.staff_permission_catalog where private.staff_has_permission(actor,permission_key))
    or exists(select from auth.sessions where user_id=actor)
    or exists(select from private.billing_test_enrollment_permits)
    or exists(select from public.notification_delivery_jobs where contact_id in(select contact_id from private.ca350_map))
    or exists(select from public.push_delivery_jobs where contact_id in(select contact_id from private.ca350_map))
    or exists(select from public.journey_access_links where contact_id in(select contact_id from private.ca350_map))
    or exists(select from private.nmi_payment_attempts where contact_id in(select contact_id from private.ca350_map))
    or exists(select from public.agreement_acceptances where contact_id in(select contact_id from private.ca350_map))
    then raise exception 'Expected isolated pre-consent state'; end if;
 if (select count(distinct x.election) from private.ca350_map x
      join public.client_agreements g on g.contact_id=x.contact_id and g.agreement_template_id=x.template_id
      join public.journey_enrollment_activations e on e.id=g.activation_id and e.contact_id=x.contact_id
      join public.client_memberships m on m.id=g.membership_id and m.activation_id=e.id and m.primary_contact_id=g.contact_id
      join public.client_access ca on ca.contact_id=x.contact_id and ca.membership_id=m.id
      join public.profiles p on p.user_id=ca.user_id and p.contact_id=ca.contact_id
      join auth.users u on u.id=p.user_id and u.email_confirmed_at is not null and u.raw_app_meta_data->>'qa_ca350'=x.contact_id::text
      where e.plan_code=x.plan_code and e.amount_cents=9900 and e.commitment_months=3 and e.minimum_contract_amount_cents=26700
        and m.plan_code=e.plan_code and m.amount_cents=e.amount_cents and m.status='pending' and not ca.needs_onboarding_claim
        and ca.status='onboarding' and ca.activated_at is null and not private.enrollment_gates_complete(e)
        and e.payment_status='pending' and e.agreement_status='sent' and e.access_status='pending'
        and g.status='sent' and g.sent_at is null and g.signed_at is null and g.waived_at is null
        and g.company_approved_by=actor and g.rendered_content_hash=encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex')
        and strpos(g.rendered_content_text,'{{')=0 and strpos(g.rendered_content_text,'CA$89')=0
        and strpos(g.rendered_content_text,'Good Faith deposit is CA$99')>0
        and strpos(g.rendered_content_text,'monthly rate is CA$99')>0
        and strpos(g.rendered_content_text,'CA$267 up front')>0
        and (x.election='monthly' and x.initial_cents=9900 and x.interval_months=1 and g.rendered_content_text like '%Monthly selected.%one calendar month%'
          or x.election='prepaid' and x.initial_cents=26700 and x.interval_months=3 and g.rendered_content_text like '%Prepaid selected.%three calendar months%')
        and not exists(select from auth.sessions s where s.user_id=ca.user_id)
        and (select count(*) from public.staff_access_audit au where au.staff_user_id=actor and au.actor_user_id=actor
          and au.new_value->>'contact'=x.contact_id::text and au.action in ('ca350_plan_save','ca350_assign'))=2)<>2
    then raise exception 'The independent TEST assignments or payer states differ'; end if;
end
$proof$;
select clock_timestamp() checked, 'PASS' as isolated_pending_pair;
commit;
