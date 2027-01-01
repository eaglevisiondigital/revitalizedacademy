-- DISPOSABLE DATABASE ONLY. Never deploy this fixture.
-- The base schema predates Office. Reconstitute the relevant columns, defaults,
-- checks, foreign keys and unique keys from the deployed PostgreSQL catalog.
-- GoTrue and unrelated HHL relations are skeletal. All rows are synthetic.
ALTER TABLE auth.users ADD COLUMN deleted_at timestamptz, ADD COLUMN is_anonymous boolean DEFAULT false, ADD COLUMN banned_until timestamptz;
CREATE TABLE auth.sessions(id uuid PRIMARY KEY, user_id uuid REFERENCES auth.users(id), not_after timestamptz);
CREATE TABLE private.hhl_registrations(id uuid PRIMARY KEY);
CREATE TABLE private.hhl_requests(request_id uuid PRIMARY KEY);


CREATE TABLE private.affiliate_memberships (
  user_id uuid not null,
  contact_id uuid not null,
  referral_profile_id uuid not null,
  status text default 'pending'::text not null,
  policy_key text not null,
  policy_revision integer not null,
  nda_acceptance_id uuid,
  role_classification_reference text,
  role_classification_actor_reference text,
  release_authorization_reference text,
  release_authorization_actor_reference text,
  access_granted_by uuid,
  access_granted_at timestamp with time zone,
  training_completed_at timestamp with time zone,
  training_evidence_reference text,
  revoked_at timestamp with time zone,
  created_at timestamp with time zone default now() not null,
  updated_at timestamp with time zone default now() not null,
  owner_nda_exemption_at timestamp with time zone,
  FOREIGN KEY (access_granted_by) REFERENCES auth.users(id),
  CHECK (((status <> 'active'::text) OR ((access_granted_by IS NOT NULL) AND (access_granted_at IS NOT NULL) AND (NULLIF(btrim(role_classification_reference), ''::text) IS NOT NULL) AND (NULLIF(btrim(role_classification_actor_reference), ''::text) IS NOT NULL) AND (NULLIF(btrim(release_authorization_reference), ''::text) IS NOT NULL) AND (NULLIF(btrim(release_authorization_actor_reference), ''::text) IS NOT NULL) AND (revoked_at IS NULL)))),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  UNIQUE (contact_id),
  FOREIGN KEY (nda_acceptance_id) REFERENCES staff_agreement_acceptances(id),
  CHECK (((nda_acceptance_id IS NOT NULL) <> (owner_nda_exemption_at IS NOT NULL))),
  PRIMARY KEY (user_id),
  FOREIGN KEY (policy_key, policy_revision) REFERENCES private.affiliate_access_policies(policy_key, revision),
  FOREIGN KEY (referral_profile_id) REFERENCES referral_profiles(id),
  UNIQUE (referral_profile_id),
  CHECK ((status = ANY (ARRAY['pending'::text, 'active'::text, 'suspended'::text, 'revoked'::text]))),
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
);

CREATE TABLE private.affiliate_touches (
  id uuid default gen_random_uuid() not null,
  token_hash text not null,
  affiliate_user_id uuid not null,
  referral_profile_id uuid not null,
  destination_key text not null,
  created_at timestamp with time zone default now() not null,
  expires_at timestamp with time zone default (now() + '30 days'::interval) not null,
  revoked_at timestamp with time zone,
  FOREIGN KEY (affiliate_user_id) REFERENCES private.affiliate_memberships(user_id),
  CHECK ((expires_at > created_at)),
  CHECK ((destination_key = ANY (ARRAY['website'::text, 'health-hope-live'::text, 'vitality-roadmap'::text]))),
  PRIMARY KEY (id),
  FOREIGN KEY (referral_profile_id) REFERENCES referral_profiles(id),
  CHECK ((token_hash ~ '^[a-f0-9]{64}$'::text)),
  UNIQUE (token_hash)
);

CREATE TABLE private.affiliate_form_pins (
  id uuid default gen_random_uuid() not null,
  source_surface text not null,
  source_record_id uuid not null,
  touch_id uuid,
  affiliate_user_id uuid,
  state text default 'pending'::text not null,
  created_at timestamp with time zone default now() not null,
  hhl_request_id uuid,
  FOREIGN KEY (affiliate_user_id) REFERENCES private.affiliate_memberships(user_id),
  CHECK (((touch_id IS NULL) = (affiliate_user_id IS NULL))),
  FOREIGN KEY (hhl_request_id) REFERENCES private.hhl_requests(request_id) ON DELETE CASCADE,
  PRIMARY KEY (id),
  CHECK ((source_surface = ANY (ARRAY['website'::text, 'health-hope-live'::text, 'vitality-roadmap'::text]))),
  UNIQUE (source_surface, source_record_id),
  CHECK ((state = ANY (ARRAY['pending'::text, 'eligible'::text, 'rejected'::text, 'converted'::text]))),
  FOREIGN KEY (touch_id) REFERENCES private.affiliate_touches(id),
  CHECK ((((source_surface = 'health-hope-live'::text) AND (hhl_request_id IS NOT NULL) AND (hhl_request_id = source_record_id)) OR ((source_surface <> 'health-hope-live'::text) AND (hhl_request_id IS NULL))))
);

CREATE TABLE private.affiliate_conversions (
  id uuid default gen_random_uuid() not null,
  source_surface text not null,
  source_record_id uuid not null,
  form_pin_id uuid not null,
  contact_id uuid not null,
  affiliate_user_id uuid not null,
  state text not null,
  created_at timestamp with time zone default now() not null,
  hhl_registration_id uuid,
  FOREIGN KEY (affiliate_user_id) REFERENCES private.affiliate_memberships(user_id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id),
  FOREIGN KEY (form_pin_id) REFERENCES private.affiliate_form_pins(id) ON DELETE CASCADE,
  UNIQUE (form_pin_id),
  FOREIGN KEY (hhl_registration_id) REFERENCES private.hhl_registrations(id) ON DELETE CASCADE,
  PRIMARY KEY (id),
  CHECK ((source_surface = ANY (ARRAY['website'::text, 'health-hope-live'::text, 'vitality-roadmap'::text]))),
  UNIQUE (source_surface, source_record_id),
  CHECK ((state = ANY (ARRAY['assigned'::text, 'existing_owner'::text])))
);

CREATE TABLE private.affiliate_lead_owners (
  contact_id uuid not null,
  affiliate_user_id uuid not null,
  source_surface text not null,
  first_conversion_id uuid,
  acquired_at timestamp with time zone default now() not null,
  revision bigint default 1 not null,
  FOREIGN KEY (affiliate_user_id) REFERENCES private.affiliate_memberships(user_id),
  FOREIGN KEY (contact_id) REFERENCES contacts(id) ON DELETE CASCADE,
  FOREIGN KEY (first_conversion_id) REFERENCES private.affiliate_conversions(id) ON DELETE SET NULL,
  UNIQUE (first_conversion_id),
  PRIMARY KEY (contact_id),
  CHECK ((revision > 0)),
  CHECK ((source_surface = ANY (ARRAY['manual'::text, 'website'::text, 'health-hope-live'::text, 'vitality-roadmap'::text])))
);

CREATE TABLE private.affiliate_task_links (
  task_id uuid not null,
  contact_id uuid not null,
  created_by uuid not null,
  created_at timestamp with time zone default now() not null,
  revision bigint default 1 not null,
  FOREIGN KEY (contact_id) REFERENCES private.affiliate_lead_owners(contact_id) ON DELETE CASCADE,
  FOREIGN KEY (created_by) REFERENCES private.affiliate_memberships(user_id),
  PRIMARY KEY (task_id),
  CHECK ((revision > 0)),
  FOREIGN KEY (task_id) REFERENCES follow_up_tasks(id) ON DELETE CASCADE
);

CREATE TABLE private.affiliate_request_receipts (
  user_id uuid not null,
  action text not null,
  request_key text not null,
  payload_hash text not null,
  result jsonb not null,
  created_at timestamp with time zone default now() not null,
  CHECK ((payload_hash ~ '^[a-f0-9]{64}$'::text)),
  PRIMARY KEY (user_id, action, request_key),
  CHECK ((request_key ~ '^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$'::text)),
  FOREIGN KEY (user_id) REFERENCES private.affiliate_memberships(user_id)
);

-- Unmodified deployed definitions for the paths exercised by this test.
-- No server data or policy decisions are stubbed into the eligibility functions.
CREATE OR REPLACE FUNCTION private.affiliate_current_authority(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select p_user_id is not null and exists (
  select 1
  from private.affiliate_memberships m
  join private.affiliate_access_policies p
    on p.policy_key=m.policy_key and p.revision=m.policy_revision
  join public.referral_profiles rp
    on rp.id=m.referral_profile_id and rp.contact_id=m.contact_id and rp.user_id=m.user_id
  left join public.staff_agreement_acceptances ac
    on ac.id=m.nda_acceptance_id and ac.staff_user_id=m.user_id
  left join public.staff_agreements a
    on a.id=ac.staff_agreement_id and a.staff_user_id=m.user_id
  left join public.agreement_templates t
    on t.id=a.agreement_template_id
  where m.user_id=p_user_id and m.status='active' and m.revoked_at is null
    and rp.status='active'
    and p.status='approved' and p.starts_at<=now()
    and (p.expires_at is null or now()<p.expires_at)
    and p.approved_at<=now()
    and p.training_mode in ('required','not_required')
    and nullif(btrim(p.training_reference),'') is not null
    and (
      (m.nda_acceptance_id is not null and m.owner_nda_exemption_at is null and (
        a.required and a.status='signed' and a.signed_at<=now()
    and a.agreement_template_id=p.nda_template_id
    and a.template_version=p.nda_template_version
    and a.content_hash=p.nda_template_hash
    and t.document_type='coach_nda'
    and ac.accepted_terms and ac.signed_at<=now()
    and ac.content_hash=a.rendered_content_hash
    and m.access_granted_at>=greatest(a.signed_at,ac.signed_at)
      ))
      or (m.nda_acceptance_id is null and m.owner_nda_exemption_at is not null
        and m.access_granted_at >= m.owner_nda_exemption_at
        and exists (
          select 1 from public.staff_access s
          join public.profiles pr on pr.user_id=s.user_id and pr.contact_id=m.contact_id
          join public.contacts c on c.id=pr.contact_id and c.record_kind='staff'
          where s.user_id=m.user_id and s.display_name in ('Justyn Oliver','Elle Oliver')
            and s.role='owner' and s.status='active' and s.onboarding_status='complete'
        ))
    )
    and m.access_granted_at<=now()
    and m.access_granted_by is not null
    and nullif(btrim(m.role_classification_reference),'') is not null
    and nullif(btrim(m.role_classification_actor_reference),'') is not null
    and nullif(btrim(m.release_authorization_reference),'') is not null
    and nullif(btrim(m.release_authorization_actor_reference),'') is not null
    and (p.training_mode='not_required' or (
      m.training_completed_at is not null and m.training_completed_at<=now()
      and nullif(btrim(m.training_evidence_reference),'') is not null
    ))
);
$function$;

CREATE OR REPLACE FUNCTION private.affiliate_friday_policy_template(p_user_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from private.affiliate_memberships m
    join private.affiliate_access_policies p on (p.policy_key,p.revision)=(m.policy_key,m.policy_revision)
    join public.agreement_templates t on t.id=p.nda_template_id
      and t.version=p.nda_template_version and t.content_hash=p.nda_template_hash
    where m.user_id=p_user_id and t.audience='staff' and t.document_type='coach_nda' and t.status='published'
  )
$function$;

CREATE OR REPLACE FUNCTION private.affiliate_referral_authority(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select private.affiliate_current_authority(p_user) and private.affiliate_friday_policy_template(p_user) and exists(
  select 1 from auth.users u where u.id=p_user and u.email_confirmed_at is not null and u.deleted_at is null
   and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=now())
 )
$function$;

CREATE OR REPLACE FUNCTION private.affiliate_require_subject()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=auth.uid(); sid text:=auth.jwt()->>'session_id';
begin
  if u is null or sid is null or
     sid !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
  then raise exception 'affiliate_access_unavailable' using errcode='42501'; end if;
  if not exists(select 1 from auth.sessions s where s.id=sid::uuid and s.user_id=u)
     or not private.affiliate_current_authority(u)
  then raise exception 'affiliate_access_unavailable' using errcode='42501'; end if;
  return u;
end;
$function$;

CREATE OR REPLACE FUNCTION private.affiliate_contact_projection(p_contact_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare u uuid:=private.affiliate_require_subject(); result jsonb;
begin
  select jsonb_build_object(
    'id',c.id,'first_name',c.first_name,'last_name',c.last_name,
    'email',c.email,'phone',c.phone,'lifecycle_stage',c.lifecycle_stage,
    'follow_up_status',c.follow_up_status,
    'next_follow_up_at',(
      select min(t.due_at)
      from private.affiliate_task_links atl
      join public.follow_up_tasks t
        on t.id=atl.task_id and t.contact_id=atl.contact_id
      where atl.contact_id=c.id and atl.created_by=u
        and t.created_by=u and t.assigned_to=u
        and t.status='open' and t.due_at is not null
    ),
    'created_at',c.created_at,'updated_at',c.updated_at,
    'source_surface',o.source_surface,'revision',o.revision
  ) into result
  from private.affiliate_lead_owners o
  join public.contacts c on c.id=o.contact_id
  where o.contact_id=p_contact_id and o.affiliate_user_id=u and c.record_kind='crm';
  if result is null then raise exception 'contact_not_found' using errcode='P0002'; end if;
  return result;
end;
$function$;

CREATE OR REPLACE FUNCTION private.affiliate_conversion_event_binding()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
 if new.source_surface='health-hope-live' then new.hhl_registration_id:=new.source_record_id;
 elsif new.hhl_registration_id is not null then raise exception 'form_binding_required' using errcode='22023'; end if;
 return new;
end $function$;

CREATE OR REPLACE FUNCTION private.affiliate_pin_form(p_surface text, p_record uuid, p_touch_hash text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare p private.affiliate_form_pins; t private.affiliate_touches;
begin
 if p_surface not in ('health-hope-live','vitality-roadmap') or p_record is null then raise exception 'form_binding_required' using errcode='22023'; end if;
 perform pg_advisory_xact_lock(hashtextextended('affiliate-form:'||p_surface||':'||p_record::text,0));
 select * into p from private.affiliate_form_pins where source_surface=p_surface and source_record_id=p_record for update;
 if p.id is not null then return p.id; end if;
 if p_touch_hash ~ '^[a-f0-9]{64}$' then
  select * into t from private.affiliate_touches where token_hash=p_touch_hash and revoked_at is null and expires_at>now()
   and private.affiliate_referral_authority(affiliate_user_id);
 end if;
 -- Even an unattributed first accepted request is frozen: a retry cannot steal it.
 insert into private.affiliate_form_pins(source_surface,source_record_id,touch_id,affiliate_user_id,state,hhl_request_id)
  values(p_surface,p_record,t.id,t.affiliate_user_id,'pending',case when p_surface='health-hope-live' then p_record else null end) returning id into p.id;
 return p.id;
end; $function$;

CREATE OR REPLACE FUNCTION private.affiliate_finish_conversion(p_form_pin_id uuid, p_contact_id uuid, p_source_record_id uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare pin private.affiliate_form_pins; receipt private.affiliate_conversions;
  oid uuid; current_owner uuid;
begin
  select * into pin from private.affiliate_form_pins where id=p_form_pin_id for update;
  if pin.id is null or pin.state not in ('eligible','converted') or
    pin.affiliate_user_id is null then return null; end if;
  -- A held/revoked Affiliate never receives a new lead.
  if not private.affiliate_current_authority(pin.affiliate_user_id) then return null; end if;
  if not exists(select 1 from public.contacts where id=p_contact_id and record_kind='crm')
  then raise exception 'contact_link_required' using errcode='22023'; end if;
  -- Prove source/contact binding from the existing accepted form boundary, not
  -- only the values supplied by a trusted caller. No health payload is selected.
  if pin.source_surface='health-hope-live' then
    if not exists (
      select 1 from private.hhl_requests req
      join private.hhl_registrations reg on reg.id=req.registration_id
      where req.request_id=pin.source_record_id and reg.id=p_source_record_id
        and reg.contact_id=p_contact_id and reg.state in ('pending','confirmed')
        and not reg.privacy_hold
    ) then raise exception 'form_contact_binding_required' using errcode='22023'; end if;
  elsif pin.source_surface='vitality-roadmap' then
    if not exists (
      select 1 from private.vitality_assessment_drafts d
      where d.id=pin.source_record_id and d.id=p_source_record_id
        and d.contact_id=p_contact_id and d.verified_at is not null
        and d.status='completed'
    ) then raise exception 'form_contact_binding_required' using errcode='22023'; end if;
  else
    -- Root-site visits propagate the token; they are not form completions.
    -- Integrate a separate general contact form only after its actual accepted
    -- submission/contact binding has been recovered and tested.
    raise exception 'website_form_handler_not_integrated' using errcode='55000';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('affiliate-owner:'||p_contact_id::text,0));
  select * into receipt from private.affiliate_conversions where form_pin_id=pin.id;
  if receipt.id is not null then
    if receipt.contact_id<>p_contact_id or receipt.source_record_id<>p_source_record_id
      or receipt.source_surface<>pin.source_surface
    then raise exception 'attribution_receipt_conflict' using errcode='22023'; end if;
    return receipt.id;
  end if;
  select * into receipt from private.affiliate_conversions
    where source_surface=pin.source_surface and source_record_id=p_source_record_id;
  if receipt.id is not null then
    if receipt.contact_id<>p_contact_id
    then raise exception 'attribution_receipt_conflict' using errcode='22023'; end if;
    -- A later Affiliate may hit the same already accepted form; do not replace
    -- its first receipt, disclose its owner, or break ordinary form success.
    return receipt.id;
  end if;
  select affiliate_user_id into current_owner
    from private.affiliate_lead_owners where contact_id=p_contact_id;
  oid:=gen_random_uuid();
  insert into private.affiliate_conversions(
    id,source_surface,source_record_id,form_pin_id,contact_id,affiliate_user_id,state
  ) values (
    oid,pin.source_surface,p_source_record_id,pin.id,p_contact_id,pin.affiliate_user_id,
    case when current_owner is null then 'assigned' else 'existing_owner' end
  );
  insert into private.affiliate_lead_owners(
    contact_id,affiliate_user_id,source_surface,first_conversion_id
  ) values (p_contact_id,pin.affiliate_user_id,pin.source_surface,oid)
  on conflict(contact_id) do nothing;
  update private.affiliate_form_pins set state='converted' where id=pin.id;
  return oid;
end;
$function$;

CREATE OR REPLACE FUNCTION public.affiliate_referral_touch(p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare m private.affiliate_memberships; t private.affiliate_touches; code text;
begin
 if current_setting('role',true)<>'service_role' then raise exception 'referral_unavailable' using errcode='42501'; end if;
 if jsonb_typeof(p_data) is distinct from 'object' or exists(select 1 from jsonb_object_keys(p_data) k where k not in ('code','destination_key','prior_hash','next_hash'))
  or p_data->>'code' !~ '^RVA-[A-F0-9]{10}$' or p_data->>'code' is null
  or p_data->>'destination_key' not in ('website','health-hope-live','vitality-roadmap') or p_data->>'destination_key' is null
  or p_data->>'next_hash' !~ '^[a-f0-9]{64}$' or p_data->>'next_hash' is null
 then raise exception 'referral_unavailable' using errcode='22023'; end if;
 select am.* into m from private.affiliate_memberships am join public.referral_profiles rp on rp.id=am.referral_profile_id
  where rp.referral_code=p_data->>'code' and private.affiliate_referral_authority(am.user_id);
 if m.user_id is null then raise exception 'referral_unavailable' using errcode='42501'; end if;
 -- A later eligible code never replaces a still-valid first touch or extends it.
 if p_data->>'prior_hash' ~ '^[a-f0-9]{64}$' then
  select * into t from private.affiliate_touches where token_hash=p_data->>'prior_hash' and revoked_at is null and expires_at>now()
   and private.affiliate_referral_authority(affiliate_user_id);
  if t.id is not null then return jsonb_build_object('state','retained','expires_at',t.expires_at); end if;
 end if;
 insert into private.affiliate_touches(token_hash,affiliate_user_id,referral_profile_id,destination_key)
  values(p_data->>'next_hash',m.user_id,m.referral_profile_id,p_data->>'destination_key') returning * into t;
 return jsonb_build_object('state','issued','expires_at',t.expires_at);
end; $function$;

CREATE OR REPLACE FUNCTION public.affiliate_vitality_command(p_action text, p_hash text, p_next_hash text, p_payload jsonb DEFAULT '{}'::jsonb, p_touch_hash text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; did uuid; cid uuid; pin uuid;
begin
 if current_setting('role',true)<>'service_role' then raise exception 'referral_unavailable' using errcode='42501'; end if;
 result:=private.vitality_resume_command(p_action,p_hash,p_next_hash,p_payload);
 if p_action='start' and result->>'mail_id' ~ '^[0-9]+$' then
  select d.id into did from private.vitality_resume_mail_attempts a join private.vitality_assessment_drafts d on d.id=a.draft_id
   where a.id=(result->>'mail_id')::bigint;
  if did is not null then perform private.affiliate_pin_form('vitality-roadmap',did,p_touch_hash); end if;
 elsif p_action='finish_final' and result->>'status'='completed' and result->>'draft_id' ~ '^[a-fA-F0-9-]{36}$' then
  did:=(result->>'draft_id')::uuid;
  select d.contact_id into cid from private.vitality_assessment_drafts d where d.id=did and d.status='completed' and d.verified_at is not null;
  select id into pin from private.affiliate_form_pins where source_surface='vitality-roadmap' and source_record_id=did for update;
  if pin is not null and cid is not null and private.affiliate_referral_authority((select p.affiliate_user_id from private.affiliate_form_pins p where p.id=pin)) then
   update private.affiliate_form_pins set state='eligible' where id=pin and state='pending';
   perform private.affiliate_finish_conversion(pin,cid,did);
  end if;
 end if;
 return result; -- Original private response only; no new health/protected projection.
end; $function$;

CREATE OR REPLACE FUNCTION private.affiliate_friday_task(p_task_id uuid, p_user_id uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select pg_catalog.jsonb_build_object(
    'id',t.id,'contact_id',t.contact_id,'title',t.title,'due_at',t.due_at,
    'priority',t.priority,'status',t.status,'created_at',t.created_at,
    'completed_at',t.completed_at,'revision',l.revision
  )
  from private.affiliate_task_links l
  join private.affiliate_lead_owners o on o.contact_id=l.contact_id
  join public.contacts c on c.id=o.contact_id and c.record_kind='crm'
  join public.follow_up_tasks t on t.id=l.task_id and t.contact_id=l.contact_id
  where l.task_id=p_task_id and l.created_by=p_user_id and o.affiliate_user_id=p_user_id
    and t.created_by=p_user_id and t.assigned_to=p_user_id
    and t.journey_id is null and t.journey_step_id is null and t.journey_action_id is null
$function$;

CREATE OR REPLACE FUNCTION public.affiliate_friday_operation(p_action text, p_input jsonb, p_idempotency_key text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  actor uuid:=private.affiliate_require_subject();
  session_id uuid:=(auth.jwt()->>'session_id')::uuid;
  expires text:=auth.jwt()->>'exp';
  allowed text[];
  is_write boolean;
  receipt private.affiliate_request_receipts;
  input_hash text;
  result jsonb;
  referral_code text;
  destination_key text;
  pathname text;
  record_id uuid;
  contact_id_arg uuid;
  cursor_id uuid;
  page_limit int:=50;
  page_ids uuid[];
  page_items jsonb;
  revision_arg bigint;
  owner_row private.affiliate_lead_owners;
  task_row private.affiliate_task_links;
  first_name_arg text;
  last_name_arg text;
  email_arg text;
  phone_arg text;
  status_arg text;
  priority_arg text;
  title_arg text;
  due_arg timestamptz;
begin
  -- Auth's authenticated PostgreSQL role can also represent an anonymous user.
  -- Recheck the provider row, claim expiry and actual live session on every RPC.
  if auth.jwt()->>'role' is distinct from 'authenticated' or expires is null
    or expires !~ '^[0-9]{1,12}$'
  then raise exception 'affiliate_access_unavailable' using errcode='42501'; end if;
  if expires::bigint<=extract(epoch from now()) or not private.affiliate_friday_policy_template(actor) or not exists (
    select 1 from auth.users u join auth.sessions s on s.user_id=u.id
    where u.id=actor and s.id=session_id and (s.not_after is null or s.not_after>now())
      and u.email_confirmed_at is not null and u.deleted_at is null
      and u.is_anonymous is false and (u.banned_until is null or u.banned_until<=now())
  ) then raise exception 'affiliate_access_unavailable' using errcode='42501'; end if;

  allowed:=case p_action
    when 'session' then array[]::text[]
    when 'referral-profile' then array[]::text[]
    when 'links.issue' then array['destination_path']
    when 'contacts.list' then array['cursor','limit']
    when 'contacts.read' then array['contact_id']
    when 'contacts.create' then array['first_name','last_name','email','phone']
    when 'contacts.update' then array['contact_id','first_name','last_name','email','phone','follow_up_status','expected_revision']
    when 'notes.list' then array['contact_id','cursor','limit']
    when 'notes.create' then array['contact_id','body']
    when 'tasks.list' then array['contact_id','cursor','limit']
    when 'tasks.create' then array['contact_id','title','due_at','priority']
    when 'tasks.update' then array['task_id','title','due_at','priority','status','expected_revision']
  end;
  if allowed is null or jsonb_typeof(p_input) is distinct from 'object' or pg_column_size(p_input)>24000
    or exists (select 1 from jsonb_object_keys(p_input) k where k<>all(allowed))
    or exists (select 1 from jsonb_each(p_input) kv where
      jsonb_typeof(kv.value)<>case when kv.key in ('limit','expected_revision') then 'number' else 'string' end
      and not (kv.key in ('due_at','phone') and jsonb_typeof(kv.value)='null'))
  then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;

  if p_input ? 'limit' then
    if p_input->>'limit' !~ '^[1-9][0-9]{0,2}$' or (p_input->>'limit')::int>100
    then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    page_limit:=(p_input->>'limit')::int;
  end if;
  cursor_id:=(p_input->>'cursor')::uuid;
  contact_id_arg:=(p_input->>'contact_id')::uuid;
  record_id:=(p_input->>'task_id')::uuid;
  if p_input ? 'expected_revision' then
    if p_input->>'expected_revision' !~ '^[1-9][0-9]{0,14}$'
    then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    revision_arg:=(p_input->>'expected_revision')::bigint;
  end if;

  is_write:=p_action in ('links.issue','contacts.create','contacts.update','notes.create','tasks.create','tasks.update');
  if is_write then
    if p_idempotency_key is null or p_idempotency_key !~ '^[A-Za-z0-9][A-Za-z0-9_-]{7,127}$'
    then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    input_hash:=encode(sha256(convert_to(p_input::text,'UTF8')),'hex');
    perform pg_advisory_xact_lock(hashtextextended('affiliate-request:'||actor||':'||p_action||':'||p_idempotency_key,0));
    select * into receipt from private.affiliate_request_receipts r
    where r.user_id=actor and r.action=p_action and r.request_key=p_idempotency_key;
    if found then
      -- A receipt never grants access after a lead is removed or reassigned.
      case p_action
        when 'contacts.create' then perform private.affiliate_contact_projection((receipt.result->>'id')::uuid);
        when 'contacts.update' then perform private.affiliate_contact_projection((receipt.result->>'id')::uuid);
        when 'notes.create' then perform private.affiliate_contact_projection((receipt.result->>'contact_id')::uuid);
        when 'tasks.create' then
          if private.affiliate_friday_task((receipt.result->>'id')::uuid,actor) is null
          then raise exception 'affiliate_record_not_found' using errcode='P0002'; end if;
        when 'tasks.update' then
          if private.affiliate_friday_task((receipt.result->>'id')::uuid,actor) is null
          then raise exception 'affiliate_record_not_found' using errcode='P0002'; end if;
        else null;
      end case;
      if receipt.payload_hash<>input_hash then raise exception 'affiliate_request_conflict' using errcode='23505'; end if;
      return receipt.result;
    end if;
  elsif p_idempotency_key is not null then
    raise exception 'invalid_affiliate_input' using errcode='22023';
  end if;

  if p_action in ('session','referral-profile','links.issue') then
    select rp.referral_code into referral_code from private.affiliate_memberships m
    join public.referral_profiles rp on rp.id=m.referral_profile_id
      and rp.contact_id=m.contact_id and rp.user_id=m.user_id and rp.status='active'
    where m.user_id=actor;
    if referral_code is null or referral_code !~ '^RVA-[A-F0-9]{10}$'
    then raise exception 'affiliate_access_unavailable' using errcode='42501'; end if;
    case p_action
      when 'session' then
        return jsonb_build_object('access','limited','profile',jsonb_build_object('referral_code',referral_code),
          'capabilities',jsonb_build_array('contacts','tasks','personal_links'));
      when 'referral-profile' then
        return jsonb_build_object('referral_code',referral_code,'status','active');
      when 'links.issue' then
        pathname:=p_input->>'destination_path';
        destination_key:=case pathname when '/' then 'website' when '/health-hope-live' then 'health-hope-live'
          when '/consult.html' then 'vitality-roadmap' end;
        if destination_key is null then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
        result:=jsonb_build_object('referral_code',referral_code,'destination_path',pathname,
          'url','https://revitalizedacademy.com/r/'||referral_code||'?to='||destination_key);
    end case;
  elsif p_action='contacts.list' then
    select array(select o.contact_id from private.affiliate_lead_owners o
      join public.contacts c on c.id=o.contact_id and c.record_kind='crm'
      where o.affiliate_user_id=actor and (cursor_id is null or o.contact_id>cursor_id)
      order by o.contact_id limit page_limit+1) into page_ids;
    select jsonb_agg(private.affiliate_contact_projection(r.id) order by r.ordinality) into page_items
      from unnest(page_ids[1:page_limit]) with ordinality r(id,ordinality);
  elsif p_action in ('contacts.read','notes.list','notes.create','tasks.create') then
    perform private.affiliate_contact_projection(contact_id_arg);
    case p_action
      when 'contacts.read' then return private.affiliate_contact_projection(contact_id_arg);
      when 'notes.list' then
        select array(select n.id from private.affiliate_lead_notes n where n.contact_id=contact_id_arg
          and n.author_user_id=actor and (cursor_id is null or n.id>cursor_id)
          order by n.id limit page_limit+1) into page_ids;
        select jsonb_agg(jsonb_build_object('id',n.id,'contact_id',n.contact_id,'body',n.body,'created_at',n.created_at) order by r.ordinality)
          into page_items from unnest(page_ids[1:page_limit]) with ordinality r(id,ordinality)
          join private.affiliate_lead_notes n on n.id=r.id;
      when 'notes.create' then
        title_arg:=btrim(p_input->>'body');
        if title_arg is null or length(title_arg)>4000 or title_arg !~ '[^[:space:]]'
        then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
        insert into private.affiliate_lead_notes as n(contact_id,author_user_id,body)
          values(contact_id_arg,actor,title_arg) returning
          jsonb_build_object('id',n.id,'contact_id',n.contact_id,'body',n.body,'created_at',n.created_at) into result;
      else null;
    end case;
  elsif p_action='tasks.list' then
    if contact_id_arg is not null then perform private.affiliate_contact_projection(contact_id_arg); end if;
    select array(select l.task_id from private.affiliate_task_links l
      join private.affiliate_lead_owners o on o.contact_id=l.contact_id
      join public.contacts c on c.id=o.contact_id and c.record_kind='crm'
      join public.follow_up_tasks t on t.id=l.task_id and t.contact_id=l.contact_id
      where l.created_by=actor and o.affiliate_user_id=actor and t.created_by=actor and t.assigned_to=actor
        and t.journey_id is null and t.journey_step_id is null and t.journey_action_id is null
        and (contact_id_arg is null or l.contact_id=contact_id_arg) and (cursor_id is null or l.task_id>cursor_id)
      order by l.task_id limit page_limit+1) into page_ids;
    select jsonb_agg(private.affiliate_friday_task(r.id,actor) order by r.ordinality) into page_items
      from unnest(page_ids[1:page_limit]) with ordinality r(id,ordinality);
  end if;

  if p_action in ('contacts.create','contacts.update') then
    first_name_arg:=btrim(p_input->>'first_name');
    last_name_arg:=btrim(p_input->>'last_name');
    email_arg:=lower(btrim(p_input->>'email'));
    phone_arg:=nullif(btrim(p_input->>'phone'),'');
    status_arg:=p_input->>'follow_up_status';
    if (p_action='contacts.create' and (first_name_arg is null or last_name_arg is null or email_arg is null))
      or (first_name_arg is not null and (length(first_name_arg)>100 or first_name_arg !~ '[^[:space:]]'))
      or (last_name_arg is not null and (length(last_name_arg)>100 or last_name_arg !~ '[^[:space:]]'))
      or (phone_arg is not null and length(phone_arg)>40)
      or (status_arg is not null and status_arg not in ('new','needs_follow_up','contacted','consultation_scheduled',
        'consultation_completed','nurture','not_ready','closed'))
      or (email_arg is not null and (length(email_arg)>254 or email_arg !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'))
    then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    if email_arg is not null then
      -- Existing form handlers acquire their identity locks before contact rows.
      perform pg_advisory_xact_lock(hashtextextended('rva-production-client:email:'||email_arg,0));
      perform pg_advisory_xact_lock(hashtextextended('vitality:'||email_arg,0));
    end if;
    if p_action='contacts.update' then
      select o.* into owner_row from private.affiliate_lead_owners o
      join public.contacts c on c.id=o.contact_id and c.record_kind='crm'
      where o.contact_id=contact_id_arg and o.affiliate_user_id=actor for update of o,c;
      if not found then raise exception 'affiliate_record_not_found' using errcode='P0002'; end if;
      if revision_arg is not null and owner_row.revision<>revision_arg
      then raise exception 'affiliate_revision_conflict' using errcode='40001'; end if;
      if p_input- 'contact_id' - 'expected_revision'='{}'::jsonb
      then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
      -- Contact traits on verified or form-bound identities require the original
      -- reconciliation workflow. Affiliate follow-up status remains editable.
      if (p_input ?| array['first_name','last_name','email','phone']) and (
        owner_row.source_surface<>'manual' or exists (
          select 1 from public.profiles p where p.contact_id=contact_id_arg
        ) or exists (select 1 from private.hhl_registrations h where h.contact_id=contact_id_arg)
          or exists (select 1 from private.vitality_assessment_drafts d where d.contact_id=contact_id_arg)
      ) then raise exception 'affiliate_identity_reconciliation_required' using errcode='40001'; end if;
    end if;
    if email_arg is not null and exists (select 1 from public.contacts c where lower(btrim(c.email))=email_arg
      and c.id is distinct from contact_id_arg)
    then raise exception 'affiliate_identity_reconciliation_required' using errcode='23505'; end if;
    if p_action='contacts.create' then
      insert into public.contacts(first_name,last_name,email,phone,record_kind,lifecycle_stage,follow_up_status,first_source,last_source)
        values(first_name_arg,last_name_arg,email_arg,phone_arg,'crm','lead','new','affiliate_office','affiliate_office')
        returning id into contact_id_arg;
      insert into private.affiliate_lead_owners(contact_id,affiliate_user_id,source_surface) values(contact_id_arg,actor,'manual');
    else
      update public.contacts c set first_name=coalesce(first_name_arg,c.first_name),last_name=coalesce(last_name_arg,c.last_name),
        email=coalesce(email_arg,c.email),phone=case when p_input ? 'phone' then phone_arg else c.phone end,
        follow_up_status=coalesce(status_arg,c.follow_up_status),updated_at=now()
        where c.id=contact_id_arg;
      update private.affiliate_lead_owners o set revision=o.revision+1 where o.contact_id=contact_id_arg;
    end if;
    result:=private.affiliate_contact_projection(contact_id_arg);
  elsif p_action in ('tasks.create','tasks.update') then
    if p_action='tasks.update' then
      select l.* into task_row from private.affiliate_task_links l
      join private.affiliate_lead_owners o on o.contact_id=l.contact_id
      join public.follow_up_tasks t on t.id=l.task_id and t.contact_id=l.contact_id
      where l.task_id=record_id and l.created_by=actor and o.affiliate_user_id=actor
        and t.created_by=actor and t.assigned_to=actor and t.journey_id is null and t.journey_step_id is null and t.journey_action_id is null
        for update of l,o,t;
      if not found then raise exception 'affiliate_record_not_found' using errcode='P0002'; end if;
      perform private.affiliate_contact_projection(task_row.contact_id);
      if revision_arg is not null and task_row.revision<>revision_arg
      then raise exception 'affiliate_revision_conflict' using errcode='40001'; end if;
      if p_input- 'task_id' - 'expected_revision'='{}'::jsonb
      then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    end if;
    title_arg:=btrim(p_input->>'title');
    priority_arg:=p_input->>'priority';
    status_arg:=p_input->>'status';
    if (p_action='tasks.create' and title_arg is null)
      or (title_arg is not null and (length(title_arg)>240 or title_arg !~ '[^[:space:]]'))
      or (priority_arg is not null and priority_arg not in ('low','normal','high','urgent'))
      or (status_arg is not null and status_arg not in ('open','completed','cancelled'))
    then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
    if p_input->>'due_at' is not null then
      if p_input->>'due_at' !~ '^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$'
      then raise exception 'invalid_affiliate_input' using errcode='22023'; end if;
      begin
        due_arg:=(p_input->>'due_at')::timestamptz;
      exception when invalid_datetime_format or datetime_field_overflow or invalid_time_zone_displacement_value then
        raise exception 'invalid_affiliate_input' using errcode='22023';
      end;
    end if;
    if p_action='tasks.create' then
      insert into public.follow_up_tasks(contact_id,assigned_to,created_by,title,due_at,priority)
        values(contact_id_arg,actor,actor,title_arg,due_arg,coalesce(priority_arg,'normal')) returning id into record_id;
      insert into private.affiliate_task_links(task_id,contact_id,created_by) values(record_id,contact_id_arg,actor);
    else
      update public.follow_up_tasks t set title=coalesce(title_arg,t.title),
        due_at=case when p_input ? 'due_at' then due_arg else t.due_at end,priority=coalesce(priority_arg,t.priority),
        status=coalesce(status_arg,t.status),completed_at=case when status_arg='completed' then coalesce(t.completed_at,now())
          when status_arg is not null then null else t.completed_at end where t.id=record_id;
      update private.affiliate_task_links l set revision=l.revision+1 where l.task_id=record_id;
    end if;
    result:=private.affiliate_friday_task(record_id,actor);
  end if;

  if page_ids is not null then
    return jsonb_build_object('items',coalesce(page_items,'[]'::jsonb),
      'next_cursor',case when cardinality(page_ids)>page_limit then page_ids[page_limit] end);
  end if;
  if result is null or not is_write then raise exception 'affiliate_record_not_found' using errcode='P0002'; end if;
  insert into private.affiliate_request_receipts(user_id,action,request_key,payload_hash,result)
    values(actor,p_action,p_idempotency_key,input_hash,result);
  return result;
end;
$function$;

CREATE TRIGGER affiliate_conversion_event_binding
  BEFORE INSERT OR UPDATE OF source_surface, source_record_id, hhl_registration_id
  ON private.affiliate_conversions FOR EACH ROW EXECUTE FUNCTION private.affiliate_conversion_event_binding();

REVOKE ALL ON FUNCTION private.affiliate_pin_form(text,uuid,text),
  private.affiliate_finish_conversion(uuid,uuid,uuid), private.affiliate_contact_projection(uuid),
  private.affiliate_current_authority(uuid), private.affiliate_friday_policy_template(uuid),
  private.affiliate_referral_authority(uuid), private.affiliate_require_subject(),
  private.affiliate_conversion_event_binding(), private.affiliate_friday_task(uuid,uuid)
  FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.affiliate_friday_operation(text,jsonb,text),
  public.affiliate_vitality_command(text,text,text,jsonb,text), public.affiliate_referral_touch(jsonb)
  FROM PUBLIC, authenticated, anon;
GRANT EXECUTE ON FUNCTION public.affiliate_friday_operation(text,jsonb,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.affiliate_vitality_command(text,text,text,jsonb,text),
  public.affiliate_referral_touch(jsonb) TO service_role;
