-- Manual, isolated #350 TEST only. Verify the non-default project before use.
-- Install after the two private verification helpers, before issuing any permit.
-- One client login may point to just one of the two signed memberships. Keep
-- normal joins and require the exact verified pair for the additional match.
-- Both elections require separate consent under the existing one-use claim lock.
-- No permit, payment, assignment, staff, privilege, collection or fixture write.
begin;
set local lock_timeout='4s';
set local statement_timeout='20s';
set local search_path='';
do $pair_checkout$
declare
  item record;
  definition text;
  original_acl aclitem[];
  original_owner oid;
  original_config text[];
begin
  if current_database()<>'postgres' or private.billing_test_receipt_enabled() is not true
    or coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh'
    or not exists(select from public.app_runtime_config where config_key='client_onboarding' and active
        and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
    or not exists(select from public.app_runtime_config where config_key='deployment_environment' and active
        and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
    or not exists(select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
    or not exists(select from cron.job where jobname='rva-350-managed-due' and not active)
    or exists(select from cron.job where jobname='rva-350-managed-due' and active)
    or (select count(*) from pg_constraint where contype='c' and convalidated
       and pg_get_constraintdef(oid) like '%sandbox%' and (conrelid,conname) in (
        ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
        ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
        ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3
    or to_regprocedure('private.ca350_payer(uuid,uuid,uuid,uuid,text)') is null
    or to_regprocedure('private.ca350_consent_ok(uuid,uuid,text)') is null
  then raise exception 'Expected isolated #350 TEST and verified pair helpers'; end if;
  lock table private.billing_test_enrollment_permits in share mode nowait;
  if exists(select from private.billing_test_enrollment_permits)
  then raise exception 'Existing enrollment permit requires reconciliation'; end if;

  -- Apply only these exact substitutions to the reviewed private functions.
  -- The before and after digests cover every line, including the unchanged
  -- pricing, contract hash, provider, replay, and row locking predicates.
  for item in select * from (values
    ('private.insert_payment_request_for_gateway(uuid,jsonb,text,uuid,uuid,text,text)'::regprocedure,
      '1d5c2109f1a0f02acfa2071ac5cf69ceb66a4f3db29b9bbfe04f3a1d4ccc3ae5',
      '798f51eaf3703191506671488abd205c564f22f9fd94e54dba4c93b7adcb3200',
      array[
        array[$old$join public.client_access a on a.membership_id=m.id$old$,$new$join public.client_access a on (
      a.membership_id=m.id or (
        v_requested_activation=v_activation.id and v_plan.plan_code='holistic_foundations_3_month'
        and v_market='CA' and v_price.currency='CAD' and v_price.amount_cents=9900
        and not a.needs_onboarding_claim and a.status<>'payment_suspended'
        and private.ca350_payer(a.user_id,p_contact,v_activation.id,m.id,null) is true
      )
    )$new$]
      ]),
    ('private.nmi_enrollment_payer(private.payment_requests,uuid)'::regprocedure,
      '908efb9e0e8223a99e4e681f7947f28a65aac207f7b63b302eab5cd3ebfe0f8f',
      'e251e17780d6163ce0d07b132702608b31d73d47cb73b768fd22122d30a5ad35',
      array[
        array[$old$JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=m.primary_contact_id$old$,$new$JOIN public.client_access ca ON ca.contact_id=m.primary_contact_id AND (
      ca.membership_id=m.id OR (
        ca.user_id=p_actor AND ca.status NOT IN ('inactive','suspended','payment_suspended')
        AND private.nmi_initial_prepayment_available(r) IS TRUE
        AND private.ca350_payer(p_actor,r.contact_id,r.activation_id,m.id,NULL) IS TRUE
      )
    )$new$]
      ]),
    ('private.rva_billing_nmi_checkout_core(text,jsonb)'::regprocedure,
      '2add39e648125c4cf93a23327dd151232102921e667ed792c774da2ffb17df94',
      'e2c16c9086f35f9ee375b130cbccc9e41da679006fed7bf972a006c010d3edaf',
      array[
        array[$old$JOIN public.client_access ca ON ca.membership_id=m.id AND ca.contact_id=a.contact_id$old$,$new$JOIN public.client_access ca ON ca.contact_id=a.contact_id AND (
          ca.membership_id=m.id OR (
            ca.user_id=(p_data->>'actor_id')::uuid AND NOT ca.needs_onboarding_claim
            AND ca.status<>'payment_suspended' AND lower(p_data->>'actor_email')=lower(request.payer_email)
            AND private.nmi_initial_prepayment_available(request) IS TRUE
            AND selected_option IN ('monthly','prepaid')
            AND private.ca350_payer(ca.user_id,a.contact_id,a.id,m.id,selected_option) IS TRUE
            AND EXISTS (
              SELECT 1 FROM private.billing_test_enrollment_permits pin
              WHERE pin.request_id=request.id AND pin.activation_id=a.id AND pin.payer_id=ca.user_id
                AND pin.payment_option=selected_option AND pin.expires_at>clock_timestamp()
                AND private.ca350_consent_ok(pin.payer_id,pin.agreement_id,selected_option) IS TRUE
                AND ((p_action='context' AND pin.claimed_at IS NULL)
                  OR (p_action='claim' AND pin.claimed_at>=statement_timestamp()
                    AND pin.xmin=pg_current_xact_id_if_assigned()::xid))
            )
          )
        )$new$]
      ]),
    ('private.billing_test_enrollment_checkout(text,jsonb)'::regprocedure,
      'ce836279dec4014b895849e5e13408245e873f6647c5c0983d98f605b6fd1e3a',
      'fc3ae21b5c6c6a4deecbac238e54fbaedf5ffad22aa5146dba6595235beb64c0',
      array[
        array[$old$    or not exists (select from private.billing_test_usd_fixture where active)
$old$,$new$$new$],
        array[$old$join private.billing_test_usd_fixture f on f.active and f.contact_id=r.contact_id and f.payer_email=r.payer_email$old$,$new$join public.contacts c on c.id=r.contact_id and lower(trim(c.email))=lower(r.payer_email)$new$],
        array[$old$join public.client_access ca on ca.membership_id=m.id and ca.contact_id=r.contact_id and ca.user_id=pin.payer_id$old$,$new$join public.client_access ca on ca.contact_id=r.contact_id and ca.user_id=pin.payer_id$new$],
        array[$old$where pin.payment_option=selected and pin.claimed_at is null and pin.expires_at>clock_timestamp()$old$,$new$where pin.payment_option=selected and pin.claimed_at is null and pin.expires_at>clock_timestamp()
    and private.ca350_payer(pin.payer_id,r.contact_id,a.id,m.id,selected) is true
    and private.ca350_consent_ok(pin.payer_id,g.id,selected) is true$new$],
        array[$old$for share of f,a,m,ca,u,g,sig nowait$old$,$new$for share of c,a,m,ca,u,g,sig nowait$new$]
      ])
  ) as edits(target,before_hash,after_hash,edits)
  loop
    select pg_get_functiondef(p.oid),p.proacl,p.proowner,p.proconfig
      into strict definition,original_acl,original_owner,original_config
      from pg_proc p where p.oid=item.target and p.prosecdef
        and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')=item.before_hash;
    for k in 1..array_length(item.edits,1) loop
      definition:=replace(definition,item.edits[k][1],item.edits[k][2]);
    end loop;
    execute definition;
    if not exists(select from pg_proc p where p.oid=item.target and p.prosecdef
      and p.proowner=original_owner and p.proacl is not distinct from original_acl
      and p.proconfig is not distinct from original_config
      and encode(sha256(convert_to(btrim(p.prosrc,E' \t\n\r'),'UTF8')),'hex')=item.after_hash)
    then raise exception 'Unexpected TEST definition or grants for %',item.target; end if;
  end loop;
end;
$pair_checkout$;
commit;
