-- Local rollback test only. Run on a fresh disposable database with fixtures.sql
-- and tests/backend/intensive-provision.sql. The synthetic second mapping
-- invokes membership backfill, so this test must never run on a shared database.
do $test$
declare f jsonb; second_tpl uuid; target uuid; actor uuid; p jsonb; original jsonb; extra_id uuid;
begin
  if current_database() !~ '^rva_gate_[0-9]+_[0-9]+$' or exists(select from auth.users)
    or exists(select from public.client_memberships)
    or (select provider_mode from private.payment_configuration where singleton) is distinct from 'sandbox'
    then raise exception 'Clean local fixture required'; end if;
  f:=pg_temp.signed_enrollment('total_wellness_12_annual','CA',true);
  actor:=(f->>'staff_id')::uuid; target:=(f->>'activation_id')::uuid;
  select to_jsonb(g) into strict original from public.client_agreements g where g.id=(f->>'agreement_id')::uuid;
  perform pg_temp.as_test_user(actor,(select email from auth.users where id=actor));
  insert into public.agreement_templates(agreement_key,name,version,content_text,content_hash,audience,document_type,
    status,published_at,requires_signature,merge_schema)
  values(gen_random_uuid()::text,'Synthetic additional terms','R1','Synthetic additional terms.','computed','client',
    'client_contract','published',now(),true,'{"required":[],"optional":[]}') returning id into second_tpl;
  insert into public.program_agreement_requirements(program_code,plan_code,currency,billing_choice,
    agreement_template_id,active,required)
  values('total-wellness-12','total_wellness_12_annual','CAD','one_time',second_tpl,true,true);
  select g.id into strict extra_id from public.client_agreements g where g.activation_id=target and g.agreement_template_id=second_tpl;
  if private.staff_signature_satisfied(target) then raise exception 'Second agreement not being enforced'; end if;
  p:=jsonb_build_object('agreement_id',extra_id,'signer_name','TEST Adult','signed_at',now()-interval '1 day','method','Paper','reference','TEST extra');
  perform private.record_staff_signature(target,actor,p,'Synthetic mixed evidence',gen_random_uuid());
  if private.staff_signature_satisfied(target) is not true then raise exception 'Mixed evidence failed'; end if;
  if (select to_jsonb(g) from public.client_agreements g where g.id=(f->>'agreement_id')::uuid) is distinct from original
    then raise exception 'Original changed'; end if;
end $test$;
select 'Passed mixed digital and staff evidence' as result;
