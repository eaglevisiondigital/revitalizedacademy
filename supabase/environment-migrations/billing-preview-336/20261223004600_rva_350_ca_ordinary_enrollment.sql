begin;
-- Ordinary TEST enrollment for the two preapproved synthetic contacts.
-- No paid access, no signature, no invitation send, no checkout permit.
set local lock_timeout='3s';
set local statement_timeout='15s';
do $target$
begin
 if current_user<>'postgres' or session_user<>'postgres' or auth.uid() is not null or
    private.billing_test_receipt_enabled() is not true or
    coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh' or
    not exists (select from public.app_runtime_config where config_key='client_onboarding' and active
      and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app') or
    not exists (select from public.app_runtime_config where config_key='deployment_environment' and active
      and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic') or
    (select count(*) from pg_constraint where contype='c' and convalidated
      and pg_get_constraintdef(oid) like '%provider_mode%sandbox%' and (conrelid,conname) in (
      ('private.nmi_payment_attempts'::regclass,'preview_attempt_mode'),
      ('private.nmi_payment_ledger'::regclass,'preview_ledger_mode'),
      ('private.nmi_webhook_inbox'::regclass,'preview_webhook_mode')))<>3 or
    not exists(select from private.billing_pair_grant_350 g join public.staff_access s on s.user_id=g.subject
      where subject='7e43a0e7-396f-4557-b307-bb379bf8fa46' and s.role='admin' and s.status='suspended' and s.onboarding_status='complete'
      and s.contact_scope='assigned' and retired_at is null and expires_at='2026-12-23 22:26:19.280305+00'
      and expires_at>clock_timestamp()) or
    (select count(*) from public.contacts where assigned_to='7e43a0e7-396f-4557-b307-bb379bf8fa46' and country='CA' and state='ON' and phone is null
      and first_source='rva-350-pair-20261222' and first_name='Synthetic' and record_kind='crm' and
      (id='e5672155-df21-4df1-adec-4bfd334d0d1e' and last_name='Monthly QA350' and email='rva-350-monthly-e5672155-df21-4df1-adec-4bfd334d0d1e@example.invalid'
      or id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3' and last_name='Prepaid QA350' and email='rva-350-prepaid-93d1fb07-88ea-451a-bd87-0a41ec3b01e3@example.invalid'))<>2 or
    exists(select from public.client_agreements where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    exists(select from public.journey_enrollment_activations where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    exists(select from private.billing_test_enrollment_permits) or
    exists(select from private.nmi_payment_attempts where contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')) or
    not exists(select from public.program_product_plans p join public.program_plan_prices r using(plan_code)
      where plan_code='holistic_foundations_3_month' and p.program_code='holistic-foundations'
      and p.active and r.active and r.currency='CAD' and r.market_code='CA' and r.amount_cents=9900
      and p.minimum_commitment_months=3 and p.minimum_contract_amount_cents=26700
      and p.post_commitment_behavior='continues_month_to_month' and p.metadata->>'agreement_status'='held')
 then raise exception 'Expected pinned 350 isolated TEST subject and unchanged pair'; end if;
end $target$;
create function private.ca350_ready(p_contact_id uuid) returns boolean
language sql stable security invoker set search_path='' as $ready$
 select private.billing_pair_admin_350(p_contact_id) is true
 and exists(
   select from private.ca350_map x
   join public.agreement_templates t on t.id=x.template_id
   join public.contacts c on c.id=x.contact_id
   join public.profiles z on z.contact_id=c.id
   join auth.users u on u.id=z.user_id
   join public.program_product_plans p on p.plan_code=x.plan_code
   join public.program_catalog pc on pc.program_code=p.program_code
   join public.program_plan_prices r on r.plan_code=x.plan_code and r.market_code=x.market_code
   where x.contact_id=p_contact_id and x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'
     and t.agreement_key='rva-ca-three-month-test-350' and t.status='published'
     and t.version=x.version and t.document_type='client_contract' and t.requires_signature
     and x.approved_hash=t.content_hash and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
     and not exists(select from public.program_agreement_requirements where agreement_template_id=t.id)
     and pc.program_code='holistic-foundations' and pc.active and p.active and r.active
     and r.id='1fa424f0-83cb-41c4-907d-2b81fdb9723d' and r.amount_cents=9900 and r.currency=x.currency
     and pc.default_commitment_months=3 and pc.metadata @> '{"good_faith_deposit_cents":9900,"staging_synthetic":true}'
     and p.minimum_commitment_months=3 and p.minimum_contract_amount_cents=26700
     and p.billing_cadence='monthly' and p.post_commitment_behavior='continues_month_to_month'
     and c.assigned_to=auth.uid() and c.email='rva-350-'||x.election||'-'||c.id::text||'@example.invalid'
     and u.email=c.email and u.raw_app_meta_data->>'qa_ca350'=c.id::text
     and u.raw_user_meta_data->>'first_name'=c.first_name and u.raw_user_meta_data->>'last_name'=c.last_name
     and not u.is_anonymous and u.phone is null and u.email_confirmed_at is not null
     and u.deleted_at is null and (u.banned_until is null or u.banned_until<=clock_timestamp())
     and not exists(select from public.staff_access where user_id=u.id)
     and not exists(select from public.profiles where contact_id=c.id and user_id<>u.id)
     and not exists(select from public.contacts where lower(trim(email))=c.email and id<>c.id)
     and not exists(select from public.client_access where user_id=u.id and contact_id<>c.id)
     and not exists(select from private.payment_requests where contact_id=c.id)
 ) $ready$;
revoke all on function private.ca350_ready(uuid) from public,anon,authenticated,service_role;

-- All member charges remain subject to existing payment checks. Neither the
-- client contract nor the enrollment can be waived for this TEST pair.
create trigger ca350_no_waiver before insert or update on public.journey_enrollment_activations
 for each row when (new.contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3')
  and (new.payment_status='waived' or new.agreement_status='waived' or new.payment_waived_at is not null))
 execute function private.ca350_global_denied();

create function private.ca350_document_guard() returns trigger
language plpgsql security definer set search_path='' as $protect$
begin
 if not private.billing_test_receipt_enabled() or new.status='waived' or new.waived_at is not null
    or new.waived_by is not null or new.sent_at is not null or new.required_client_signatures is distinct from 1
    or not exists(select from private.ca350_map x join public.client_memberships m on m.primary_contact_id=x.contact_id
         join public.journey_enrollment_activations a on a.id=m.activation_id and a.contact_id=m.primary_contact_id
         where x.contact_id=new.contact_id and x.template_id=new.agreement_template_id
           and new.template_version=x.version and new.content_hash=x.approved_hash
           and new.agreement_key='rva-ca-three-month-test-350' and a.plan_code=x.plan_code
           and m.id=new.membership_id and a.id=new.activation_id and a.metadata->>'ca350_election'=x.election)
  then raise exception 'Restricted TEST agreement binding required' using errcode='42501'; end if;
 if tg_op='INSERT' then
   if new.status is distinct from 'not_sent' or new.created_by is distinct from auth.uid()
      or new.rendered_content_hash is not null or new.signed_at is not null or not private.ca350_ready(new.contact_id)
   then raise exception 'Ordinary TEST draft required' using errcode='42501'; end if;
 else
   if (old.id,old.contact_id,old.activation_id,old.membership_id,old.agreement_template_id,old.created_by)
        is distinct from (new.id,new.contact_id,new.activation_id,new.membership_id,new.agreement_template_id,new.created_by)
     then raise exception 'Reassignment prohibited' using errcode='42501'; end if;
   if old.status='not_sent' then
     if new.status is distinct from 'sent' or not private.ca350_ready(new.contact_id)
       or new.company_approved_by is distinct from auth.uid() or new.company_approved_at is distinct from now()
       or new.signed_at is not null or new.rendered_content_hash is null or new.rendered_content_text is null
       or new.rendered_content_hash<>encode(sha256(convert_to(new.rendered_content_text,'UTF8')),'hex')
     then raise exception 'Expected a verified TEST assignment' using errcode='42501'; end if;
   else
     if old.status not in ('sent','viewed') or new.status not in ('viewed','signed','declined')
       or (to_jsonb(old)-array['status','viewed_at','signed_at','declined_at','updated_at']) is distinct from
          (to_jsonb(new)-array['status','viewed_at','signed_at','declined_at','updated_at'])
       or not exists(select from public.client_access ca where ca.contact_id=new.contact_id and ca.membership_id=new.membership_id
         and ca.user_id=auth.uid() and not ca.needs_onboarding_claim)
       or (new.status='signed' and (new.signed_at is null or not exists(select from public.agreement_acceptances aa
            where aa.client_agreement_id=new.id and aa.contact_id=new.contact_id and aa.signed_by_user_id=auth.uid()
            and aa.signer_role='primary_client' and aa.signature_type='typed' and aa.accepted_terms and aa.content_hash=new.rendered_content_hash)))
     then raise exception 'Original signer action required' using errcode='42501'; end if;
   end if;
 end if;
 return new;
end
$protect$;
revoke all on function private.ca350_document_guard() from public,anon,authenticated,service_role;
create or replace trigger ca350_hold_until_assignment before insert or update on public.client_agreements
 for each row when (new.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7' or new.contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e','93d1fb07-88ea-451a-bd87-0a41ec3b01e3'))
 execute function private.ca350_document_guard();
create trigger ca350_keep_original before update on public.client_agreements
 for each row when (old.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7' and old.agreement_template_id is distinct from new.agreement_template_id)
 execute function private.ca350_global_denied();

-- Within the isolated, atomic contract release migration only.
do $ca350_before$
declare v record; prior_path text:=current_setting('search_path');
begin
  if private.billing_test_receipt_enabled() is not true
     or coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh'
     or not exists(select from public.app_runtime_config where config_key='client_onboarding'
         and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
     or (select count(*) from private.ca350_map)<>2
     or (select count(distinct x.contact_id) from private.ca350_map x
          join public.agreement_templates t on t.id=x.template_id and t.status='published'
          and t.audience='client' and t.document_type='client_contract' and t.requires_signature
          and t.version=x.version and t.content_hash=x.approved_hash and t.agreement_key='rva-ca-three-month-test-350'
          and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
          where x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
            and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
              or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid')))<>2
     or exists(select from public.program_agreement_requirements where agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid)
  then raise exception 'Expected the isolated published TEST 350 pair and no global mapping'; end if;
  -- Match the deparser context of the read-only snapshot, local to this block.
  perform set_config('search_path','pg_catalog,public',true);
  for v in select * from (values
      ('private.issue_required_agreements_for_membership()','2344676fe773fd9e71f5773c0009466f3670235791bce947d86bfdb417f83ad2'),
      ('private.sync_client_agreement_to_activation()','d4c85bd5c41b4b3864bccf9813ec2077b7e68c2eef8f13f268d70d723ddda613'),
      ('private.enrollment_gates_complete(public.journey_enrollment_activations)','ae523edfcd1439f93414b64ea639a2f1233c486a2691b9b4c78814b3c2becba0'),
      ('private.queue_primary_client_agreement_email()','7b231c718b673fc4bd346cbdca24fc2b476bdc2c743d2c0156d94480f79a4323'),
      ('private.notify_client_agreement_status()','70e41bf8940501e8a731f5cd24bb5d86884094f92b3fb482bcc97e9f35cc0130')) as checked(fn,hash)
  loop
    if encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.fn)),'UTF8')),'hex') is distinct from v.hash then
      raise exception 'Unexpected before source for %',v.fn;
    end if;
  end loop;
  perform set_config('search_path',prior_path,true);
end
$ca350_before$;

CREATE OR REPLACE FUNCTION private.issue_required_agreements_for_membership()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  r record;
begin
  if NEW.status not in ('pending','active') then return NEW; end if;

  -- Standalone billing memberships have no enrollment agreement.
  if NEW.activation_id is null then return NEW; end if;
  if not exists (select from public.journey_enrollment_activations a where a.id=NEW.activation_id
    and a.contact_id=NEW.primary_contact_id and a.program_code=NEW.program_code)
  then raise exception 'Agreement binding unavailable' using errcode='22023'; end if;

  -- TEST 350. The two reserved contacts can only receive their exact mapped draft.
  if NEW.primary_contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid,'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid) then
    select t.id,t.agreement_key,t.version,t.content_hash into strict r
    from private.ca350_map x
    join public.contacts c on c.id=x.contact_id
    join public.agreement_templates t on t.id=x.template_id
    join public.journey_enrollment_activations a on a.id=NEW.activation_id
    where x.contact_id=NEW.primary_contact_id and NEW.program_code=a.program_code
      and NEW.currency=a.currency and NEW.amount_cents=a.amount_cents
      and NEW.commitment_months=a.commitment_months and NEW.billing_choice=a.billing_choice
      and x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
      and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
        or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid'))
      and private.billing_test_receipt_enabled() is true
      and c.first_source='rva-350-pair-20261222' and c.record_kind='crm'
      and c.country='CA' and c.phone is null
      and lower(c.email)='rva-350-'||x.election||'-'||x.contact_id::text||'@example.invalid'
      and t.status='published' and t.audience='client' and t.document_type='client_contract' and t.requires_signature
      and t.version=x.version and t.content_hash=x.approved_hash and t.agreement_key='rva-ca-three-month-test-350'
      and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
      and a.contact_id=x.contact_id and a.program_code='holistic-foundations'
      and a.metadata->>'ca350_election'=x.election and a.plan_price_id='1fa424f0-83cb-41c4-907d-2b81fdb9723d'::uuid
      and a.plan_code=x.plan_code and a.billing_choice='monthly' and a.billing_cadence='monthly'
      and a.currency='CAD' and a.amount_cents=9900 and a.commitment_months=3
      and a.minimum_contract_amount_cents=26700 and a.market_code='CA'
      and a.post_commitment_behavior='continues_month_to_month' and a.merchant_route='CA_NMI';
    if not exists(select from public.client_agreements g
       where g.contact_id=NEW.primary_contact_id and g.agreement_template_id=r.id) then
      insert into public.client_agreements(
        contact_id,membership_id,activation_id,agreement_template_id,
        agreement_key,template_version,content_hash,status,created_by
      ) values(
        NEW.primary_contact_id,NEW.id,NEW.activation_id,r.id,
        r.agreement_key,r.version,r.content_hash,'not_sent',NEW.created_by
      );
    end if;
    if not exists(select from public.client_agreements g where g.contact_id=NEW.primary_contact_id
          and g.activation_id=NEW.activation_id and g.membership_id=NEW.id
          and g.agreement_template_id=r.id and g.agreement_key=r.agreement_key
          and g.template_version=r.version and g.content_hash=r.content_hash and g.status<>'waived')
       or exists(select from public.client_agreements g where g.contact_id=NEW.primary_contact_id
          and g.agreement_template_id is distinct from r.id) then
      raise exception 'TEST enrollment draft mismatch' using errcode='42501';
    end if;
    return NEW;
  end if;

  for r in
    select at.id,at.agreement_key,at.version,at.content_hash
    from public.program_agreement_requirements par
    join public.agreement_templates at on at.id=par.agreement_template_id
    where par.program_code=NEW.program_code
      and par.active
      and par.required
      and at.status='published'
    order by par.sort_order
  loop
    insert into public.client_agreements(
      contact_id,membership_id,activation_id,agreement_template_id,
      agreement_key,template_version,content_hash,status,created_by
    )
    values(
      NEW.primary_contact_id,NEW.id,NEW.activation_id,r.id,
      r.agreement_key,r.version,r.content_hash,'not_sent',NEW.created_by
    )
    -- Already issued or prepared documents belong to their original membership.
    on conflict (contact_id,agreement_template_id) do nothing;
  end loop;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION private.sync_client_agreement_to_activation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_program_code text;
  v_required integer:=0;
  v_satisfied integer:=0;
  v_declined integer:=0;
  v_sent integer:=0;
begin
  if NEW.activation_id is null then return NEW; end if;

  select a.program_code
  into v_program_code
  from public.journey_enrollment_activations a
  where a.id=NEW.activation_id;

  -- TEST 350. Only one verified mapped copy may satisfy this activation.
  if NEW.contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid,'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid) or NEW.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid then
    select 1,case when g.status='signed' and g.signed_at is not null
                    and private.agreement_signatures_satisfied(g) is true
                    and g.rendered_content_hash=encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex')
                    and exists(
                      select 1 from public.agreement_acceptances acc
                      join public.client_access ca on ca.contact_id=g.contact_id and ca.membership_id=g.membership_id
                        and ca.user_id=acc.signed_by_user_id and ca.needs_onboarding_claim is false
                      join public.profiles pr on pr.user_id=ca.user_id and pr.contact_id=g.contact_id
                      join auth.users u on u.id=ca.user_id and lower(u.email)=lower(c.email)
                      where acc.client_agreement_id=g.id and acc.contact_id=g.contact_id
                        and acc.accepted_terms and acc.signer_role='primary_client'
                        and acc.content_hash=g.rendered_content_hash and acc.signature_type='typed'
                        and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false
                        and not exists (select from public.staff_access sa where sa.user_id=u.id)
                    ) then 1 else 0 end,
           case when g.status='declined' then 1 else 0 end,
           case when g.status in ('sent','viewed','signed') then 1 else 0 end
      into strict v_required,v_satisfied,v_declined,v_sent
      from private.ca350_map x
      join public.contacts c on c.id=x.contact_id
      join public.agreement_templates t on t.id=x.template_id
      join public.journey_enrollment_activations a on a.id=NEW.activation_id
      join public.client_agreements g on g.id=NEW.id
      join public.client_memberships m on m.id=g.membership_id
      where x.contact_id=NEW.contact_id and g.status<>'waived'
        and x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
        and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
          or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid'))
        and private.billing_test_receipt_enabled() is true
        and c.first_source='rva-350-pair-20261222' and c.record_kind='crm'
        and c.country='CA' and c.phone is null
        and lower(c.email)='rva-350-'||x.election||'-'||x.contact_id::text||'@example.invalid'
        and t.status='published' and t.audience='client' and t.document_type='client_contract' and t.requires_signature
        and t.version=x.version and t.content_hash=x.approved_hash and t.agreement_key='rva-ca-three-month-test-350'
        and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
        and a.contact_id=x.contact_id and a.program_code='holistic-foundations'
        and a.metadata->>'ca350_election'=x.election and a.plan_price_id='1fa424f0-83cb-41c4-907d-2b81fdb9723d'::uuid
        and a.plan_code=x.plan_code and a.billing_choice='monthly' and a.billing_cadence='monthly'
        and a.currency='CAD' and a.amount_cents=9900 and a.commitment_months=3
        and a.minimum_contract_amount_cents=26700 and a.market_code='CA'
        and a.post_commitment_behavior='continues_month_to_month' and a.merchant_route='CA_NMI'
        and g.agreement_template_id=t.id and g.contact_id=x.contact_id
        and g.agreement_key=t.agreement_key and g.template_version=t.version and g.content_hash=t.content_hash
        and g.membership_id=m.id and m.activation_id=a.id and g.activation_id=a.id
        and m.primary_contact_id=x.contact_id and m.program_code=a.program_code
        and g.required_client_signatures=1 and g.waived_at is null and g.waived_by is null;
    if NEW.status='signed' and v_satisfied<>1 then
      raise exception 'TEST enrollee acceptance required' using errcode='42501';
    end if;
  else
  select count(*)
  into v_required
  from public.program_agreement_requirements par
  where par.program_code=v_program_code
    and par.active
    and par.required;

  if v_required>0 then
    select
      count(*) filter (
        where exists (
          select 1
          from public.client_agreements ca
          where ca.activation_id=NEW.activation_id
            and ca.agreement_template_id=par.agreement_template_id
            and private.agreement_signatures_satisfied(ca)
        )
      ),
      count(*) filter (
        where exists (
          select 1
          from public.client_agreements ca
          where ca.activation_id=NEW.activation_id
            and ca.agreement_template_id=par.agreement_template_id
            and ca.status='declined'
        )
      ),
      count(*) filter (
        where exists (
          select 1
          from public.client_agreements ca
          where ca.activation_id=NEW.activation_id
            and ca.agreement_template_id=par.agreement_template_id
            and ca.status in ('sent','viewed','signed','waived')
        )
      )
    into v_satisfied,v_declined,v_sent
    from public.program_agreement_requirements par
    where par.program_code=v_program_code
      and par.active
      and par.required;
  else
    select
      count(*) filter (where private.agreement_signatures_satisfied(ca)),
      count(*) filter (where ca.status='declined'),
      count(*) filter (where ca.status in ('sent','viewed','signed','waived')),
      count(*)
    into v_satisfied,v_declined,v_sent,v_required
    from public.client_agreements ca
    join public.agreement_templates t on t.id=ca.agreement_template_id
    where ca.activation_id=NEW.activation_id
      and (t.status<>'retired' or ca.status in ('signed','waived'));
  end if;

  end if;

  if v_declined>0 then
    update public.journey_enrollment_activations
    set agreement_status='declined',updated_at=now()
    where id=NEW.activation_id;
  elsif v_required>0 and v_satisfied=v_required then
    update public.journey_enrollment_activations
    set agreement_status='signed',
        agreement_signed_at=coalesce(agreement_signed_at,now()),
        agreement_completion_method=coalesce(agreement_completion_method,'revitalized_esign'),
        updated_at=now()
    where id=NEW.activation_id;
  else
    update public.journey_enrollment_activations
    set agreement_status=case when v_sent>0 then 'sent' else 'not_sent' end,
        updated_at=now()
    where id=NEW.activation_id;
  end if;

  return NEW;
end;
$function$;

CREATE OR REPLACE FUNCTION private.enrollment_gates_complete(a public.journey_enrollment_activations)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
  select private.enrollment_payment_satisfied(a)
  and (
    case
      when a.contact_id in ('e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid,'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid) then
        coalesce(a.payment_status='paid' and a.agreement_status='signed'
          and private.enrollment_payment_satisfied(a) is true
          and exists (
            select 1 from private.ca350_map x
            join public.contacts c on c.id=x.contact_id
            join public.agreement_templates t on t.id=x.template_id
            join public.client_agreements g on g.contact_id=x.contact_id and g.activation_id=a.id
            join public.client_memberships m on m.id=g.membership_id
            where x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
              and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
                or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid'))
              and private.billing_test_receipt_enabled() is true
              and c.first_source='rva-350-pair-20261222' and c.record_kind='crm'
              and c.country='CA' and c.phone is null
              and lower(c.email)='rva-350-'||x.election||'-'||x.contact_id::text||'@example.invalid'
              and t.status='published' and t.audience='client' and t.document_type='client_contract' and t.requires_signature
              and t.version=x.version and t.content_hash=x.approved_hash and t.agreement_key='rva-ca-three-month-test-350'
              and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
              and a.contact_id=x.contact_id and a.program_code='holistic-foundations'
              and a.metadata->>'ca350_election'=x.election and a.plan_price_id='1fa424f0-83cb-41c4-907d-2b81fdb9723d'::uuid
              and a.plan_code=x.plan_code and a.billing_choice='monthly' and a.billing_cadence='monthly'
              and a.currency='CAD' and a.amount_cents=9900 and a.commitment_months=3
              and a.minimum_contract_amount_cents=26700 and a.market_code='CA'
              and a.post_commitment_behavior='continues_month_to_month' and a.merchant_route='CA_NMI'
              and g.agreement_template_id=t.id and g.contact_id=x.contact_id
              and g.agreement_key=t.agreement_key and g.template_version=t.version and g.content_hash=t.content_hash
              and g.membership_id=m.id and m.activation_id=a.id and g.activation_id=a.id
              and m.primary_contact_id=x.contact_id and m.program_code=a.program_code
              and g.required_client_signatures=1 and g.waived_at is null and g.waived_by is null
              and g.status='signed' and g.signed_at is not null
              and private.agreement_signatures_satisfied(g) is true
              and g.rendered_content_hash=encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex')
              and exists(
                select 1 from public.agreement_acceptances acc
                join public.client_access ca on ca.contact_id=g.contact_id and ca.membership_id=g.membership_id
                  and ca.user_id=acc.signed_by_user_id and ca.needs_onboarding_claim is false
                join public.profiles pr on pr.user_id=ca.user_id and pr.contact_id=g.contact_id
                join auth.users u on u.id=ca.user_id and lower(u.email)=lower(c.email)
                where acc.client_agreement_id=g.id and acc.contact_id=g.contact_id
                  and acc.accepted_terms and acc.signer_role='primary_client'
                  and acc.content_hash=g.rendered_content_hash and acc.signature_type='typed'
                  and u.email_confirmed_at is not null and u.deleted_at is null and u.is_anonymous is false
                  and not exists (select from public.staff_access sa where sa.user_id=u.id)
              )
          ),false)
      when exists (
        select 1
        from public.program_agreement_requirements par
        where par.program_code=a.program_code
          and par.active
          and par.required
      ) then
        not exists (
          select 1
          from public.program_agreement_requirements par
          where par.program_code=a.program_code
            and par.active
            and par.required
            and not exists (
              select 1
              from public.client_agreements ca
              where ca.activation_id=a.id
                and ca.agreement_template_id=par.agreement_template_id
                and private.agreement_signatures_satisfied(ca)
            )
        )
      else
        (
          exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
          )
          and not exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
              and not private.agreement_signatures_satisfied(ca)
          )
        )
        or (
          a.agreement_status='waived'
          and not exists (
            select 1
            from public.client_agreements ca
            join public.agreement_templates t on t.id=ca.agreement_template_id
            where ca.activation_id=a.id
              and (t.status<>'retired' or ca.status in ('signed','waived'))
          )
        )
    end
  );
$function$;

CREATE OR REPLACE FUNCTION private.queue_primary_client_agreement_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private', 'extensions'
AS $function$
declare
  v_email text;
  v_origin text;
  v_needs_claim boolean:=false;
  v_journey_id uuid;
  v_token text;
  v_body text;
begin
  -- TEST 350. Account-only review with no email or notification fanout.
  if NEW.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid then
    if NEW.contact_id is null or NEW.contact_id not in ('e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid,'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid)
      or NEW.sent_at is not null or private.billing_test_receipt_enabled() is not true
      or not exists (select from private.ca350_map x where x.contact_id=NEW.contact_id
        and x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
            and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
              or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid'))) then
      raise exception 'TEST agreement delivery forbidden' using errcode='42501';
    end if;
    return NEW;
  end if;

  if new.status <> 'sent' then
    return new;
  end if;

  if tg_op='UPDATE'
     and old.status='sent'
     and old.sent_at is not distinct from new.sent_at then
    return new;
  end if;

  select lower(trim(c.email))
  into v_email
  from public.contacts c
  where c.id=new.contact_id;

  if v_email is null or v_email='' then
    return new;
  end if;

  select config_value->>'origin'
  into v_origin
  from public.app_runtime_config
  where config_key='client_onboarding' and active
  limit 1;

  if v_origin is null
     or v_origin !~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?$' then
    raise exception 'An approved HTTPS onboarding origin must be configured before sending client agreements';
  end if;

  select coalesce(ca.needs_onboarding_claim,false)
  into v_needs_claim
  from public.client_access ca
  where ca.contact_id=new.contact_id
  limit 1;

  if v_needs_claim then
    select a.journey_id
    into v_journey_id
    from public.journey_enrollment_activations a
    where a.id=new.activation_id
      and a.contact_id=new.contact_id
    limit 1;

    if v_journey_id is null then
      raise exception 'Enrollment journey is required before sending this agreement';
    end if;

    v_token:=encode(extensions.gen_random_bytes(32),'hex');

    insert into public.journey_access_links(
      contact_id,journey_id,token_hash,active,expires_at,created_by
    )
    values(
      new.contact_id,
      v_journey_id,
      encode(extensions.digest(v_token,'sha256'),'hex'),
      true,
      now()+interval '30 days',
      new.created_by
    );

    v_body:='Your personalized ReVitalized Academy agreement is ready to review and sign. '
      ||'Open your secure enrollment link, sign in with this email address, and review your agreement: '
      ||v_origin||'/member/onboarding/#enroll='||v_token;
  else
    v_body:='Your personalized ReVitalized Academy agreement is ready to review and sign. '
      ||'Sign in to your secure member account here: '
      ||v_origin||'/member/onboarding/';
  end if;

  update public.notification_delivery_jobs
  set status='cancelled',
      body='Agreement delivery superseded.',
      updated_at=now()
  where client_agreement_id=new.id
    and status in ('queued','failed','blocked');

  insert into public.notification_delivery_jobs(
    contact_id,
    client_agreement_id,
    channel,
    provider,
    recipient,
    subject,
    body
  )
  values(
    new.contact_id,
    new.id,
    'email',
    'resend',
    v_email,
    'Your ReVitalized Academy agreement is ready',
    v_body
  );

  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION private.notify_client_agreement_status()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_user_id uuid;
  v_name text;
  v_title text;
  v_body text;
begin
  -- TEST 350. Account-only review with no email or notification fanout.
  if NEW.agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid then
    if NEW.contact_id is null or NEW.contact_id not in ('e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid,'93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid)
      or NEW.sent_at is not null or private.billing_test_receipt_enabled() is not true
      or not exists (select from private.ca350_map x where x.contact_id=NEW.contact_id
        and x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
            and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
              or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid'))) then
      raise exception 'TEST agreement delivery forbidden' using errcode='42501';
    end if;
    return NEW;
  end if;

  if NEW.status not in ('sent','viewed','signed','declined') then
    return NEW;
  end if;

  if TG_OP='UPDATE' and OLD.status=NEW.status then
    return NEW;
  end if;

  select ca.user_id
  into v_user_id
  from public.client_access ca
  where ca.contact_id=NEW.contact_id
    and ca.user_id is not null
  limit 1;

  if v_user_id is null then
    return NEW;
  end if;

  select at.name
  into v_name
  from public.agreement_templates at
  where at.id=NEW.agreement_template_id;

  v_title := case NEW.status
    when 'sent' then 'Agreement ready to review'
    when 'viewed' then 'Agreement opened'
    when 'signed' then 'Agreement completed'
    when 'declined' then 'Agreement declined'
  end;

  v_body := coalesce(v_name,'Your ReVitalized agreement');

  insert into public.member_notifications(
    user_id,contact_id,notification_type,title,body,status,source_type,source_id
  )
  values(
    v_user_id,
    NEW.contact_id,
    'agreement_'||NEW.status,
    v_title,
    v_body,
    'unread',
    'agreement',
    NEW.id
  )
  on conflict (user_id,notification_type,source_type,source_id)
    where source_id is not null
  do nothing;

  return NEW;
end;
$function$;

do $ca350_after$
declare v record; prior_path text:=current_setting('search_path');
begin
  if private.billing_test_receipt_enabled() is not true
     or coalesce(current_setting('app.settings.project_ref',true),'nqijwrtgnivvkocwqkmh')<>'nqijwrtgnivvkocwqkmh'
     or not exists(select from public.app_runtime_config where config_key='client_onboarding'
         and active and config_value->>'origin'='https://deploy-preview-350--revitalizedacademy.netlify.app')
     or (select count(*) from private.ca350_map)<>2
     or (select count(distinct x.contact_id) from private.ca350_map x
          join public.agreement_templates t on t.id=x.template_id and t.status='published'
          and t.audience='client' and t.document_type='client_contract' and t.requires_signature
          and t.version=x.version and t.content_hash=x.approved_hash and t.agreement_key='rva-ca-three-month-test-350'
          and t.content_hash=encode(sha256(convert_to(t.content_text,'UTF8')),'hex')
          where x.template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid and x.plan_code='holistic_foundations_3_month'
            and ((x.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e'::uuid and x.election='monthly')
              or (x.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3'::uuid and x.election='prepaid')))<>2
     or exists(select from public.program_agreement_requirements where agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid)
  then raise exception 'Expected the isolated published TEST 350 pair and no global mapping'; end if;
  -- Match the deparser context of the read-only snapshot, local to this block.
  perform set_config('search_path','pg_catalog,public',true);
  for v in select * from (values
      ('private.issue_required_agreements_for_membership()','96e1e86b27bfc877069d3e9a2e5b32d315fc1759526ab156f668ecdeb663b074'),
      ('private.sync_client_agreement_to_activation()','bf24663e92575a5994d44f6787ce33908d92f0866cd42e04beba87bd8d4e246b'),
      ('private.enrollment_gates_complete(public.journey_enrollment_activations)','426afabff111699cc302485f28f1d3e9ce8c49262dc0a0cfbe90b9f8ee138cf6'),
      ('private.queue_primary_client_agreement_email()','f08ae02ddfa890ea1798c7ad5ebbde7ec60cf0b7dfb4960fa411596c687dd043'),
      ('private.notify_client_agreement_status()','a8c5356bc3ef6fe8f1d8e7b36dceeb37a2e6bc9d49a45b3784fe87c7f2f4d190')) as checked(fn,hash)
  loop
    if encode(sha256(convert_to(pg_get_functiondef(to_regprocedure(v.fn)),'UTF8')),'hex') is distinct from v.hash then
      raise exception 'Unexpected after source for %',v.fn;
    end if;
  end loop;
  perform set_config('search_path',prior_path,true);
end
$ca350_after$;

-- New-contact branch of 20261212233938, with fixed TEST scope.
-- No existing enrollment, agreement or access record can be reassigned.
-- Only the normal foundation trigger provisions the household and access.
create function private.ca350_save(p_contact_id uuid,p_plan_code text)
returns jsonb language plpgsql security invoker set search_path='' as $save$
declare
  v_actor constant uuid:=auth.uid();
  v_contact public.contacts%rowtype;
  v_program public.program_catalog%rowtype;
  v_payer uuid;
  v_election text;
  v_template uuid;
  v_options jsonb;
  v_plan jsonb;
  v_snapshot jsonb;
  v_journey uuid;
  v_step uuid;
  v_activation uuid;
  v_member uuid;
  v_draft uuid;
begin
  if v_actor is null or private.billing_pair_admin_350(p_contact_id) is not true
    or private.ca350_ready(p_contact_id) is not true
  then raise exception 'Scoped TEST enrollment required' using errcode='42501'; end if;
  perform private.require_production_enrollment_owner(p_contact_id);
  if p_plan_code is distinct from 'holistic_foundations_3_month'
  then raise exception 'Unsupported TEST plan' using errcode='22023'; end if;

  select c.* into strict v_contact from public.contacts c
    where c.id=p_contact_id and c.assigned_to=v_actor and c.record_kind='crm'
      and c.first_source='rva-350-pair-20261222' and c.country='CA' and c.state='ON'
    for update;
  select r.election,r.template_id into strict v_election,v_template
    from private.ca350_map r join public.agreement_templates t on t.id=r.template_id
    where r.contact_id=v_contact.id and r.plan_code=p_plan_code
      and ((r.contact_id='e5672155-df21-4df1-adec-4bfd334d0d1e' and r.election='monthly')
        or (r.contact_id='93d1fb07-88ea-451a-bd87-0a41ec3b01e3' and r.election='prepaid'))
      and t.status='published' and t.audience='client' and t.document_type='client_contract'
      and t.requires_signature
    for share of r,t;
  select p.user_id into strict v_payer
    from public.profiles p join auth.users u on u.id=p.user_id
    where p.contact_id=p_contact_id and p.user_id<>v_actor and u.email_confirmed_at is not null
      and u.deleted_at is null and u.is_anonymous is false
      and (u.banned_until is null or u.banned_until<=clock_timestamp())
      and lower(u.email)=lower(v_contact.email)
      and not exists(select from public.staff_access s where s.user_id=p.user_id)
    for share of p;
  if exists(select from public.profiles where contact_id=p_contact_id and user_id<>v_payer)
    or exists(select from public.profiles where user_id=v_payer and contact_id<>p_contact_id)
    or exists(select from auth.users where lower(trim(email))=lower(v_contact.email) and id<>v_payer)
    or exists(select from public.contacts where lower(trim(email))=lower(v_contact.email) and id<>p_contact_id)
    or exists(select from public.client_access where contact_id=p_contact_id or user_id=v_payer)
    or exists(select from public.client_memberships where primary_contact_id=p_contact_id)
    or exists(select from public.households where primary_contact_id=p_contact_id)
    or exists(select from public.household_members where contact_id=p_contact_id)
    or exists(select from public.journey_enrollment_activations where contact_id=p_contact_id)
    or exists(select from public.contact_journeys where contact_id=p_contact_id)
    or exists(select from public.client_agreements where contact_id=p_contact_id)
    or exists(select from private.payment_requests where contact_id=p_contact_id)
  then raise exception 'New independent verified enrollment required' using errcode='22023'; end if;

  v_options:=private.production_client_plan_options(p_contact_id);
  select x.value into strict v_plan from jsonb_array_elements(v_options->'plans') x
    where x.value->>'plan_code'=p_plan_code;
  if v_options->>'market_code' is distinct from 'CA'
    or coalesce((v_plan->>'catalog_only')::boolean,false)
    or (v_plan @> '{
      "program_code":"holistic-foundations","plan_code":"holistic_foundations_3_month",
      "billing_cadence":"monthly","billing_interval_months":1,
      "price_id":"1fa424f0-83cb-41c4-907d-2b81fdb9723d","market_code":"CA",
      "currency":"CAD","merchant_route":"CA_NMI","checkout_state":"sandbox_ready",
      "amount_cents":9900,"minimum_commitment_months":3,
      "minimum_contract_amount_cents":26700,"post_commitment_behavior":"continues_month_to_month",
      "eligibility":{"eligible":true}}'::jsonb) is not true
  then raise exception 'Unapproved TEST selection' using errcode='22023'; end if;
  select c.* into strict v_program from public.program_catalog c
    join public.program_product_plans p on p.program_code=c.program_code
    join public.program_plan_prices pr on pr.plan_code=p.plan_code
    where c.program_code=v_plan->>'program_code' and c.active and p.active and pr.active
      and p.plan_code=p_plan_code and pr.id=(v_plan->>'price_id')::uuid
    for share of c,p,pr;
  if (private.production_client_plan_options(p_contact_id)->'plans' @> jsonb_build_array(v_plan)) is not true
    or private.ca350_ready(p_contact_id) is not true
  then raise exception 'Plan or release changed while saving' using errcode='40001'; end if;

  -- Both elections use the same recurring catalog price. Prepayment is
  -- selected independently by the payer at checkout, never billed as monthly.
  v_snapshot:=jsonb_build_object('enrollment_plan',v_plan,'synthetic',true,
    'environment','test','ca350_election',v_election);
  v_journey:=public.ensure_contact_journey(p_contact_id,'direct_membership',
    jsonb_build_object('source','production_owner_enrollment','environment','test','synthetic',true));
  select s.id into strict v_step from public.contact_journey_steps s
    join public.contact_journeys j on j.id=s.journey_id
    where j.id=v_journey and j.contact_id=p_contact_id and j.journey_key='direct_membership'
      and s.step_key='payment_agreement';
  insert into public.journey_enrollment_activations(
    contact_id,journey_id,journey_step_id,program_code,program_name,plan_code,plan_price_id,
    market_code,merchant_route,billing_choice,billing_cadence,amount_cents,currency,commitment_months,
    coverage_months,minimum_contract_amount_cents,post_commitment_behavior,created_by,metadata)
  values(p_contact_id,v_journey,v_step,v_program.program_code,v_program.name,p_plan_code,
    (v_plan->>'price_id')::uuid,v_plan->>'market_code',v_plan->>'merchant_route',
    v_plan->>'billing_cadence',v_plan->>'billing_cadence',(v_plan->>'amount_cents')::integer,
    v_plan->>'currency',(v_plan->>'minimum_commitment_months')::integer,
    (v_plan->>'coverage_months')::integer,(v_plan->>'minimum_contract_amount_cents')::integer,
    v_plan->>'post_commitment_behavior',v_actor,v_snapshot)
  returning id into strict v_activation;
  update public.client_memberships m set
    plan_code=a.plan_code,plan_price_id=a.plan_price_id,market_code=a.market_code,merchant_route=a.merchant_route,
    billing_choice=a.billing_choice,billing_cadence=a.billing_cadence,amount_cents=a.amount_cents,
    currency=a.currency,commitment_months=a.commitment_months,
    commitment_ends_at=m.starts_at+make_interval(months=>a.commitment_months),coverage_months=a.coverage_months,
    minimum_contract_amount_cents=a.minimum_contract_amount_cents,
    post_commitment_behavior=a.post_commitment_behavior,metadata=m.metadata||v_snapshot,updated_at=now()
  from public.journey_enrollment_activations a
  where a.id=v_activation and a.contact_id=p_contact_id and a.program_code=v_program.program_code
    and a.payment_status='pending' and a.access_status='pending' and a.agreement_status='not_sent'
    and m.activation_id=a.id and m.program_code=a.program_code and m.primary_contact_id=p_contact_id
    and m.status='pending' and m.starts_at is not null
  returning m.id into strict v_member;

  -- The scoped membership trigger must have selected exactly the released
  -- draft. This method neither renders nor issues it and cannot claim access.
  select g.id into strict v_draft from public.client_agreements g
    where g.contact_id=p_contact_id and g.activation_id=v_activation and g.membership_id=v_member
      and g.agreement_template_id=v_template and g.status='not_sent'
      and g.signed_at is null and g.waived_at is null and g.sent_at is null;
  if (select count(*) from public.client_agreements where contact_id=p_contact_id)<>1
    or not exists(select from public.client_access ca where ca.contact_id=p_contact_id
      and ca.user_id=v_payer and ca.membership_id=v_member and ca.needs_onboarding_claim
      and ca.activated_at is null and ca.status in ('onboarding','ready'))
    or exists(select from public.notification_delivery_jobs where client_agreement_id=v_draft)
    or exists(select from private.payment_requests where contact_id=p_contact_id)
    or private.billing_pair_admin_350(p_contact_id) is not true
  then raise exception 'Independent TEST draft required' using errcode='22023'; end if;
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(p_contact_id,'production_plan_intent_configured','TEST enrollment plan saved',v_actor,
      jsonb_build_object('program_code',v_program.program_code,'plan_code',p_plan_code,
        'price_id',v_plan->'price_id','market_code','CA','currency','CAD','merchant_route',v_plan->'merchant_route',
        'election',v_election,'activation_id',v_activation,'membership_id',v_member,'draft_id',v_draft));
  return jsonb_build_object('enrollment_created',true,'activation_id',v_activation,'membership_id',v_member,
    'contact_id',p_contact_id,'plan_code',p_plan_code,'program_code',v_program.program_code,
    'agreement_mapping_ready',true,'agreement_publication_status','released',
    'agreement_template_ids',jsonb_build_array(v_template),'agreement_id',v_draft,
    'election',v_election,'agreement_status','not_sent','payment_status','pending','activation_status','pending',
    'amount_cents',v_plan->'amount_cents','commitment_months',v_plan->'minimum_commitment_months',
    'minimum_contract_amount_cents',v_plan->'minimum_contract_amount_cents','currency',v_plan->'currency');
end
$save$;
revoke all on function private.ca350_save(uuid,text) from public,anon,authenticated,service_role;

-- Account-only assign path adapted from the ordinary December enrollment writer.
-- Only the explicit no-email branch exists. Financial fields are server-rendered.
create function private.ca350_assign(p_contact_id uuid,p_agreement_template_id uuid,p_merge_values jsonb,p_send boolean)
returns uuid language plpgsql security invoker set search_path='' as $assign$
declare
  a public.journey_enrollment_activations;
  g public.client_agreements;
  t public.agreement_templates;
  m public.client_memberships;
  x private.ca350_map;
  u uuid;
  fullname text;
  appendix text;
  vals jsonb;
  rendered text;
  digest text;
begin
  if not private.ca350_ready(p_contact_id) or p_send is distinct from false
       or p_merge_values is distinct from '{}'::jsonb or p_agreement_template_id is distinct from '5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid
  then raise exception 'Exact no-mail TEST assignment required' using errcode='42501'; end if;
  perform private.require_production_enrollment_owner(p_contact_id);
  select concat_ws(' ',first_name,last_name) into strict fullname from public.contacts where id=p_contact_id for update;
  select * into strict x from private.ca350_map where contact_id=p_contact_id and template_id=p_agreement_template_id for share;
  select * into strict t from public.agreement_templates where id=x.template_id and content_hash=x.approved_hash
    and status='published' and requires_signature and version=x.version for share;
  select * into strict a from public.journey_enrollment_activations where contact_id=p_contact_id for update;
  select * into strict m from public.client_memberships where primary_contact_id=p_contact_id for update;
  select * into strict g from public.client_agreements where contact_id=p_contact_id for update;
  if (a.plan_code,a.program_code,a.billing_choice,a.amount_cents,a.minimum_contract_amount_cents,
        a.commitment_months,a.currency,a.market_code,a.access_status,a.payment_status,a.agreement_status,a.metadata->>'ca350_election')
      is distinct from (x.plan_code,'holistic-foundations'::text,'monthly'::text,9900,26700,3,'CAD'::text,'CA'::text,
         'pending'::text,'pending'::text,'not_sent'::text,x.election)
     or (m.activation_id,m.status,m.plan_code,m.plan_price_id,m.currency,m.amount_cents,m.commitment_months,m.metadata->>'ca350_election')
       is distinct from (a.id,'pending'::text,a.plan_code,a.plan_price_id,a.currency,a.amount_cents,a.commitment_months,x.election)
     or a.plan_price_id is distinct from '1fa424f0-83cb-41c4-907d-2b81fdb9723d'::uuid
     or (g.membership_id,g.activation_id,g.agreement_template_id,g.content_hash,g.status,g.created_by)
       is distinct from (m.id,a.id,t.id,x.approved_hash,'not_sent'::text,auth.uid())
     or g.rendered_content_text is not null or g.signed_at is not null or g.sent_at is not null
     or g.waived_at is not null or g.company_approved_by is not null or a.created_by is distinct from auth.uid()
     or a.paid_at is not null or a.agreement_signed_at is not null or m.created_by is distinct from auth.uid()
     or exists(select from public.agreement_acceptances where client_agreement_id=g.id or contact_id=p_contact_id)
     or exists(select from private.external_enrollment_deposits where activation_id=a.id)
     or exists(select from public.payment_records where activation_id=a.id)
     or exists(select from public.journey_access_links where contact_id=p_contact_id)
  then raise exception 'Expected original unsigned TEST enrollment draft' using errcode='42501'; end if;
  select ca.user_id into strict u from public.client_access ca join public.profiles z on z.contact_id=ca.contact_id and z.user_id=ca.user_id
   join auth.users au on au.id=z.user_id and au.email_confirmed_at is not null and au.raw_app_meta_data->>'qa_ca350'=p_contact_id::text
   where ca.contact_id=p_contact_id and ca.membership_id=m.id and ca.needs_onboarding_claim and ca.activated_at is null
    and ca.user_id<>auth.uid() and ca.status in ('invited','onboarding','ready') for update of ca;
  appendix:=case x.election
    when 'monthly' then 'Monthly selected. The first payment is CA$99. The next CA$99 payment is due one calendar month after the first payment.'
    when 'prepaid' then 'Prepaid selected. The first payment is CA$267 for three months. The next CA$99 payment is due three calendar months after the first payment.'
    end;
  vals:=jsonb_build_object('client_name',fullname,'program_name','Holistic Foundations','appendix_a_plan_structure',appendix);
  perform private.validate_agreement_merge_values(t.merge_schema,vals);
  rendered:=private.render_agreement_content(t.content_text,vals);
  if rendered is null or strpos(rendered,'{{')>0 or strpos(rendered,appendix)=0
    or strpos(rendered,'CA$89')>0 or strpos(rendered,'CA$267 up front')=0
    or strpos(rendered,'Good Faith deposit is CA$99')=0 or strpos(rendered,'monthly rate is CA$99')=0
  then raise exception 'Incomplete TEST terms'; end if;
  digest:=encode(sha256(convert_to(rendered,'UTF8')),'hex');
  update public.client_agreements set merge_values=vals, rendered_content_text=rendered, rendered_content_hash=digest,
    status='sent',sent_at=null,company_approved_by=auth.uid(),company_approved_at=now(),
    company_approver_name='Synthetic QA350',updated_at=clock_timestamp()
    where id=g.id and status='not_sent';
  if not found then raise exception 'Expected unassigned document'; end if;
  -- Account linkage follows the normal bind_assigned_enrollment staff branch.
  -- The authenticated member must still review and sign. Access remains unpaid.
  update public.client_access ca set needs_onboarding_claim=false,invited_at=coalesce(ca.invited_at,now()),updated_at=now()
    where ca.contact_id=p_contact_id and ca.user_id=u and ca.membership_id=m.id and ca.needs_onboarding_claim
      and ca.activated_at is null and exists(select from public.client_agreements b where b.id=g.id
        and b.status='sent' and b.sent_at is null and b.rendered_content_hash=digest
        and b.company_approved_by=auth.uid() and b.company_approved_at=now());
  if not found or not private.ca350_ready(p_contact_id) or
    not exists(select from public.journey_enrollment_activations e where e.id=a.id and e.agreement_status='sent'
      and e.payment_status='pending' and e.access_status='pending' and not private.enrollment_gates_complete(e))
    then raise exception 'Verified limited account binding required' using errcode='42501'; end if;
  insert into public.contact_activity(contact_id,activity_type,title,actor_user_id,metadata)
    values(p_contact_id,'assigned_enrollment_linked','TEST agreement linked to verified client account',auth.uid(),
      jsonb_build_object('activation_id',a.id,'agreement_id',g.id,'member_id',u,'template_version',x.version,
       'content_hash',digest,'election',x.election,'email',false));
  return g.id;
end
$assign$;
revoke all on function private.ca350_assign(uuid,uuid,jsonb,boolean) from public,anon,authenticated,service_role;

-- The approved grant is suspended at rest. Activation lasts one transaction
-- and permits exactly one typed operation under the genuine authenticated UID.
create function private.ca350_enter(target uuid) returns void
language plpgsql security invoker set search_path='' as $enter$
declare who uuid:=auth.uid();
begin
 if who is distinct from '7e43a0e7-396f-4557-b307-bb379bf8fa46'::uuid or not private.billing_pair_scope_350(target)
 then raise exception 'Scoped TEST Administrator required' using errcode='42501'; end if;
 perform 1 from private.billing_pair_grant_350 where subject=who and retired_at is null
   and expires_at='2026-12-23 22:26:19.280305+00' and expires_at>clock_timestamp() for update;
 if not found then raise exception 'TEST grant unavailable' using errcode='42501'; end if;
 update public.staff_access set status='active',updated_at=clock_timestamp()
  where user_id=who and status='suspended' and role='admin' and contact_scope='assigned';
 if not found then raise exception 'TEST scope unavailable' using errcode='42501'; end if;
 perform private.refresh_staff_onboarding_status(who);
 if private.ca350_ready(target) is not true
    or (select count(*) from public.contacts where private.staff_can_access_contact(who,id))<>2
    or exists(select from public.my_staff_permissions() where allowed and permission_key not in ('crm.view','finance.view','finance.manage'))
 then raise exception 'Verified TEST pair needed' using errcode='42501'; end if;
 perform private.require_production_enrollment_owner(target);
end
$enter$;
create function private.ca350_leave(target uuid,action_name text,doc uuid) returns void
language plpgsql security invoker set search_path='' as $leave$
declare who uuid:=auth.uid();
begin
 if action_name not in ('ca350_plan_save','ca350_assign') or not private.ca350_ready(target)
   or not exists(select from public.client_agreements where id=doc and contact_id=target
     and agreement_template_id='5b581f7a-dcae-475c-a93f-9dc38a27c7f7' and signed_at is null and sent_at is null
     and status=case when action_name='ca350_plan_save' then 'not_sent' else 'sent' end)
   or exists(select from public.notification_delivery_jobs where contact_id=target or client_agreement_id=doc)
   or exists(select from public.push_delivery_jobs where contact_id=target)
   or exists(select from public.journey_access_links where contact_id=target)
   or exists(select from public.agreement_acceptances where contact_id=target)
   or exists(select from public.client_access where contact_id=target and (activated_at is not null or status='active'))
   then raise exception 'No send or premature access allowed' using errcode='42501'; end if;
 update public.staff_access set status='suspended',updated_at=clock_timestamp()
   where user_id=who and status='active' and role='admin' and contact_scope='assigned';
 if not found or not private.billing_pair_scope_350(target) or exists(select from public.my_staff_permissions() where allowed)
 then raise exception 'Idle scope required' using errcode='42501'; end if;
 insert into public.staff_access_audit(staff_user_id,action,actor_user_id,previous_value,new_value,reason)
    values(who,action_name,who,'{"status":"suspended"}',jsonb_build_object('status','suspended','contact',target,'agreement',doc),
      'DT authorized TEST 350 synthetic enrollment. No email, signature or payment action.');
end
$leave$;
revoke all on function private.ca350_enter(uuid),private.ca350_leave(uuid,text,uuid) from public,anon,authenticated,service_role;

create function public.save_production_client_plan_intent(p_contact_id uuid,p_plan_code text)
returns jsonb language plpgsql security definer set search_path='' set lock_timeout='2s' as $save_public$
declare r jsonb;
begin
 if p_plan_code is distinct from 'holistic_foundations_3_month'
   then raise exception 'Expected TEST three-month plan' using errcode='42501'; end if;
 perform private.ca350_enter(p_contact_id);
 r:=private.ca350_save(p_contact_id,p_plan_code);
 perform private.ca350_leave(p_contact_id,'ca350_plan_save',(r->>'agreement_id')::uuid);
 return r;
end
$save_public$;
create function public.assign_enrollment_agreement(p_contact_id uuid,p_agreement_template_id uuid,p_merge_values jsonb,p_send boolean default true)
returns uuid language plpgsql security definer set search_path='' set lock_timeout='2s' as $assign_public$
declare g uuid;
begin
 if p_send is distinct from false or p_agreement_template_id is distinct from '5b581f7a-dcae-475c-a93f-9dc38a27c7f7'::uuid or p_merge_values is distinct from '{}'::jsonb
   then raise exception 'Expected no-send TEST mapping and server-selected terms' using errcode='42501'; end if;
 perform private.ca350_enter(p_contact_id);
 g:=private.ca350_assign(p_contact_id,p_agreement_template_id,p_merge_values,p_send);
 perform private.ca350_leave(p_contact_id,'ca350_assign',g);
 return g;
end
$assign_public$;
revoke all on function public.save_production_client_plan_intent(uuid,text),public.assign_enrollment_agreement(uuid,uuid,jsonb,boolean)
  from public,anon,authenticated,service_role;
grant execute on function public.save_production_client_plan_intent(uuid,text),public.assign_enrollment_agreement(uuid,uuid,jsonb,boolean)
  to authenticated;
notify pgrst,'reload schema';
commit;
