-- Private, append-only observations of prior signatures. Only the separately
-- authorized staff action may call the writer. No client API or lifecycle
-- trigger is installed here. A record is never a portal acceptance.
create table private.staff_signature_evidence (
  id uuid primary key default gen_random_uuid(),
  activation_id uuid not null references public.journey_enrollment_activations(id),
  contact_id uuid not null references public.contacts(id),
  agreement_id uuid references public.client_agreements(id),
  agreement_template_id uuid references public.agreement_templates(id),
  agreement_hash text,
  enrollment_terms jsonb not null,
  actor_id uuid not null references auth.users(id),
  signer_name text not null check (length(signer_name) between 1 and 200),
  signed_at timestamptz not null,
  method text not null check (length(method) between 1 and 120),
  reference text not null check (length(reference) between 1 and 500),
  reason text not null check (length(trim(reason))>0),
  nonce uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(actor_id,nonce),
  check (isfinite(signed_at) and signed_at<=recorded_at),
  check (agreement_id is null or (agreement_hash is not null and agreement_template_id is not null))
);
create index staff_signature_evidence_activation_idx on private.staff_signature_evidence(activation_id,agreement_id);
alter table private.staff_signature_evidence enable row level security;
revoke all on private.staff_signature_evidence from public,anon,authenticated,service_role;

-- A correction on the same activation must not reuse evidence for old terms.
create function private.staff_signature_terms(a public.journey_enrollment_activations)
returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('program',a.program_code,'plan',a.plan_code,'price',a.plan_price_id,
    'market',a.market_code,'amount_cents',a.amount_cents,'currency',a.currency,'choice',a.billing_choice,
    'cadence',a.billing_cadence,'commitment',a.commitment_months,'coverage',a.coverage_months,
    'minimum',a.minimum_contract_amount_cents,'post_commitment',a.post_commitment_behavior,
    'snapshot',a.metadata->'enrollment_plan')
$$;

-- Match the program, plan, currency, billing choice and interval. Generic
-- and plan-specific mappings can point to the same binding agreement.
create function private.staff_signature_templates(a public.journey_enrollment_activations)
returns uuid[] language sql stable security invoker set search_path='' as $$
  with mapped as (
    select r.agreement_template_id from public.program_agreement_requirements r
    where r.program_code=a.program_code and r.active and r.required
      and (r.plan_code=a.plan_code or (r.plan_code is null and a.program_code<>'holistic-foundations'))
      and (r.billing_choice is null or r.billing_choice=a.billing_choice)
      and (r.currency is null or r.currency=a.currency)
      and (to_jsonb(r)->>'billing_interval_months' is null or
        to_jsonb(r)->>'billing_interval_months'=a.metadata#>>'{enrollment_plan,billing_interval_months}')
  )
  select array(
    select agreement_template_id from mapped
    union
    select g.agreement_template_id from public.client_agreements g
    join public.agreement_templates t on t.id=g.agreement_template_id
    where not exists(select from mapped) and g.activation_id=a.id and g.contact_id=a.contact_id
      and g.status<>'withdrawn' and (t.status<>'retired' or g.status in ('signed','waived'))
      and not (g.status='not_sent' and exists (
        select from public.client_agreements replacement
        where replacement.activation_id=a.id and replacement.contact_id=a.contact_id
          and replacement.agreement_key=g.agreement_key and replacement.status='signed'))
    order by 1)
$$;

create function private.record_staff_signature(p_activation uuid,p_actor uuid,p_payload jsonb,p_reason text,p_nonce uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare
  a public.journey_enrollment_activations; g public.client_agreements;
  signer text:=trim(p_payload->>'signer_name'); how text:=trim(p_payload->>'method');
  ref text:=trim(p_payload->>'reference'); signed_when timestamptz;
  templates uuid[]; template uuid; evidence uuid;
begin
  if p_actor is null or auth.uid() is distinct from p_actor then
    raise exception 'Authorized staff identity required' using errcode='42501';
  end if;
  select * into a from public.journey_enrollment_activations where id=p_activation for update;
  if not found then raise exception 'Enrollment unavailable' using errcode='22023'; end if;
  perform private.require_production_delivery_actor(p_actor,a.contact_id);
  if jsonb_typeof(p_payload) is distinct from 'object' or p_nonce is null or nullif(trim(p_reason),'') is null
    or jsonb_typeof(p_payload->'signer_name') is distinct from 'string'
    or jsonb_typeof(p_payload->'method') is distinct from 'string'
    or jsonb_typeof(p_payload->'reference') is distinct from 'string'
    or jsonb_typeof(p_payload->'signed_at') is distinct from 'string'
    or coalesce(jsonb_typeof(p_payload->'agreement_id'),'null') not in ('null','string')
    or length(signer) not between 1 and 200 or length(how) not between 1 and 120
    or length(ref) not between 1 and 500 or (signer||how||ref) ~ '[[:cntrl:]]'
    or p_payload->>'signed_at' !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}[T ][0-9]{2}:[0-9]{2}(:[0-9]{2}([.][0-9]{1,6})?)?(Z|[+-][0-9]{2}:[0-9]{2})$'
  then raise exception 'Signature evidence requires signer, time, method and reference' using errcode='22023'; end if;
  if p_payload-array['signer_name','signed_at','method','reference','agreement_id']::text[]<>'{}'::jsonb
    then raise exception 'Unexpected signature evidence fields' using errcode='22023'; end if;
  begin
    signed_when:=(p_payload->>'signed_at')::timestamptz;
    if not isfinite(signed_when) or signed_when>clock_timestamp()
      then raise exception 'Prior signature time required' using errcode='22023'; end if;
    if p_payload->>'agreement_id' is not null then
      select * into g from public.client_agreements
        where id=(p_payload->>'agreement_id')::uuid and activation_id=a.id and contact_id=a.contact_id for share;
      if not found then raise exception 'Agreement does not belong to this enrollment' using errcode='22023'; end if;
      template:=g.agreement_template_id;
    else
      templates:=private.staff_signature_templates(a);
      if cardinality(templates)=1 then template:=templates[1]; end if;
    end if;
  exception when invalid_text_representation or invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
    raise exception 'Invalid signature date or agreement' using errcode='22023';
  end;
  insert into private.staff_signature_evidence(activation_id,contact_id,agreement_id,agreement_template_id,
    agreement_hash,enrollment_terms,actor_id,signer_name,signed_at,method,reference,reason,nonce)
    values(a.id,a.contact_id,g.id,template,coalesce(g.rendered_content_hash,g.content_hash),
      private.staff_signature_terms(a),p_actor,signer,signed_when,how,ref,trim(p_reason),p_nonce)
    returning id into evidence;
  return evidence;
end $$;

-- Signature component only. The staff action owns payment, identity and
-- access projection. No status flag or bare document hash proves acceptance.
create function private.staff_signature_satisfied(p_activation uuid)
returns boolean language plpgsql stable security invoker set search_path='' as $$
declare
  a public.journey_enrollment_activations; g public.client_agreements;
  templates uuid[]; template uuid; terms jsonb;
begin
  select * into a from public.journey_enrollment_activations where id=p_activation;
  if not found then return false; end if;
  if exists(select from public.household_members h where h.contact_id=a.contact_id and
      (h.guardian_contact_id is not null or h.relationship_type in ('child','dependent')
       or h.date_of_birth>current_date-interval '18 years')) then return false; end if;
  templates:=private.staff_signature_templates(a);
  terms:=private.staff_signature_terms(a);
  -- External paper can cover a single missing copy. It may never stand in
  -- for several requirements or an existing two-signature document.
  if cardinality(templates)=0 then templates:=array[null::uuid]; end if;
  foreach template in array templates loop
    select * into g from public.client_agreements where activation_id=a.id and contact_id=a.contact_id
      and agreement_template_id=template;
    if g.id is not null then
      if g.status='signed' and g.signed_at is not null and private.agreement_signatures_satisfied(g)
        and (g.rendered_content_hash is null or g.rendered_content_hash=encode(sha256(convert_to(g.rendered_content_text,'UTF8')),'hex'))
        and exists(select from public.agreement_templates t where t.id=template and t.content_hash=g.content_hash
          and t.version=g.template_version and t.agreement_key=g.agreement_key)
      then continue; end if;
      if g.required_client_signatures<>1 or nullif(trim(g.merge_values->>'secondary_client_name'),'') is not null
        or exists(select from private.agreement_signer_invitations i where i.agreement_id=g.id and i.revoked_at is null)
      then return false; end if;
    elsif cardinality(templates)<>1 then return false;
    end if;
    if not exists(
      select from private.staff_signature_evidence e
      where e.activation_id=a.id and e.contact_id=a.contact_id and e.enrollment_terms=terms
        and e.agreement_template_id is not distinct from template
        and ((e.agreement_id is not distinct from g.id
              and e.agreement_hash is not distinct from coalesce(g.rendered_content_hash,g.content_hash))
          -- Enrollment creation can seed an empty not_sent placeholder.
          -- An external original never stands in for a later rendered copy.
          or (e.agreement_id is null and cardinality(templates)=1 and g.status='not_sent'
              and g.sent_at is null and g.rendered_content_hash is null and g.rendered_content_text is null))
        and not exists(select from public.household_members h where h.contact_id=a.contact_id
          and h.date_of_birth>(e.signed_at at time zone 'America/Toronto')::date-interval '18 years')
    ) then return false; end if;
  end loop;
  return true;
end $$;

revoke all on function private.staff_signature_terms(public.journey_enrollment_activations),
  private.staff_signature_templates(public.journey_enrollment_activations),
  private.record_staff_signature(uuid,uuid,jsonb,text,uuid),private.staff_signature_satisfied(uuid)
  from public,anon,authenticated,service_role;
