-- Install only on the Vitality + Advocate Office lineage, in one transaction.
-- No backfill. Stop on drift instead of replacing unrelated intake changes.
begin;

DO $precondition$
DECLARE
  dependency record;
BEGIN
  FOR dependency IN SELECT * FROM (VALUES
    ('private.vitality_resume_command(text,text,text,jsonb)'::regprocedure, 'a6fea044a8fe4c9f71e58e58f119a7fb692c0f8c00fc71ea76ab2f063add294f'),
    ('public.vitality_resume_command(text,text,text,jsonb)'::regprocedure, '0226aa87a1bbe7f4cf8c30a77555eaa5198b9eedff23bd0631bc26c73e911c5e'),
    ('public.affiliate_vitality_command(text,text,text,jsonb,text)'::regprocedure, '5baf48c82f991ff4d8420060969c465a54317bf5fa9d46a1e1dbba56a2968ecb'),
    ('private.affiliate_pin_form(text,uuid,text)'::regprocedure, '5cf97c59aae414b64fa543eda98e07bf4bb4946291c0150c9648995a9a7b29a2'),
    ('private.affiliate_finish_conversion(uuid,uuid,uuid)'::regprocedure, '037e0b954d10b927459b3e75f29539a5139a544e90c18553df5daf675b6145fe')
  ) AS expected(routine, body_sha256)
  LOOP
    IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc
        WHERE oid=dependency.routine) IS DISTINCT FROM dependency.body_sha256 THEN
      RAISE EXCEPTION 'Review the current definition of % before installing Vitality referrals', dependency.routine;
    END IF;
  END LOOP;
END;
$precondition$;

-- The private implementation matches 20261008192530 except for the insert
-- marker. Only the successful INSERT path can set it. Both service wrappers
-- remove the marker before returning the original response.
CREATE OR REPLACE FUNCTION private.vitality_resume_command(p_action text, p_hash text, p_next_hash text, p_payload jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE d private.vitality_assessment_drafts%rowtype; c uuid; w uuid; j uuid; e text; n integer; s jsonb; r integer; b text; referral text; sales_rep text; referral_other text; lim private.vitality_resume_rate_limits%rowtype; m private.vitality_resume_mail_attempts%rowtype; new_contact boolean:=false; new_draft boolean:=false; request_hash text;
BEGIN
 IF p_action IN ('start','recover') THEN
  e:=lower(trim(p_payload->>'email'));
  IF e IS NULL OR length(e)>254 OR e !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' OR p_next_hash IS NULL OR p_next_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
  IF p_action='start' THEN
   referral:=nullif(trim(coalesce(p_payload->>'referral_source', '')), '');
   sales_rep:=CASE WHEN referral='Sales Rep' THEN trim(coalesce(p_payload->>'sales_rep_name', '')) ELSE '' END;
   referral_other:=CASE WHEN referral='Other' THEN trim(coalesce(p_payload->>'referral_source_other', '')) ELSE '' END;
   IF referral IS NOT NULL AND (NOT referral=ANY(ARRAY['Facebook','Instagram','Google Search','YouTube','LinkedIn','TikTok','Friend / Family','Existing Client','Event / Webinar','Church / Community','Podcast','Email','Sales Rep','Other'])
    OR (referral='Sales Rep' AND (sales_rep='' OR length(sales_rep)>160))
    OR (referral='Other' AND (referral_other='' OR length(referral_other)>240))) THEN RAISE EXCEPTION 'Invalid referral details' USING ERRCODE='22023'; END IF;
  END IF;
  -- Serialize exact normalized-email matching and rate limiting; never ILIKE a user email.
  PERFORM pg_advisory_xact_lock(hashtextextended('vitality:'||e,0));
  b:=encode(extensions.digest(e,'sha256'),'hex');
  SELECT count(*),min(id::text)::uuid INTO n,c FROM public.contacts WHERE lower(trim(email))=e;
  IF n>1 THEN RETURN '{}'::jsonb; END IF; -- Ambiguous historical identity fails closed.
  IF c IS NULL AND p_action='start' THEN
   BEGIN
    INSERT INTO public.contacts(first_name,last_name,email,phone,lifecycle_stage,first_source,last_source,referral_source,sales_rep_name,referral_source_other)
     VALUES(left(p_payload->>'first_name',100),left(p_payload->>'last_name',100),e,left(p_payload->>'phone',40),'assessment_lead','website_vitality_assessment','website_vitality_assessment',referral,nullif(sales_rep,''),nullif(referral_other,'')) RETURNING id INTO c;
    -- A duplicate, recovery or existing CRM match must never authorize early access.
    new_contact:=FOUND;
   EXCEPTION WHEN unique_violation THEN
    SELECT id INTO c FROM public.contacts WHERE lower(email)=e;
   END;
  END IF;
  IF c IS NULL THEN RETURN '{}'::jsonb; END IF;
  IF p_action='start' THEN
   UPDATE public.contacts SET
    sales_rep_name=CASE WHEN referral_source IS NULL THEN nullif(sales_rep,'') ELSE sales_rep_name END,
    referral_source_other=CASE WHEN referral_source IS NULL THEN nullif(referral_other,'') ELSE referral_source_other END,
    referral_source=coalesce(referral_source,referral),updated_at=now()
   WHERE id=c;
  END IF;
  SELECT * INTO d FROM private.vitality_assessment_drafts WHERE contact_id=c AND status<>'completed' FOR UPDATE;
  IF NOT FOUND AND p_action='start' THEN
   IF EXISTS(SELECT 1 FROM public.workflow_records WHERE contact_id=c AND workflow_type='vitality_assessment' AND status='completed') THEN RETURN '{}'::jsonb; END IF;
   SELECT id INTO w FROM public.workflow_records WHERE contact_id=c AND workflow_type='vitality_assessment' AND status='in_progress' ORDER BY created_at DESC,id LIMIT 1;
   IF w IS NULL THEN
    INSERT INTO public.workflow_records(contact_id,workflow_type,status,current_step,completion_percent,started_at,last_activity_at)
     VALUES(c,'vitality_assessment','in_progress','lead_capture',0,now(),now()) RETURNING id INTO w;
   END IF;
   SELECT id INTO j FROM public.contact_journeys WHERE contact_id=c AND status IN ('active','paused','nurture') ORDER BY created_at DESC,id LIMIT 1;
   IF j IS NULL THEN j:=public.ensure_contact_journey(c,'assessment_first','{"source":"website_vitality_assessment"}'); END IF;
   INSERT INTO private.vitality_assessment_drafts(contact_id,workflow_id,journey_id,recipient,identity)
    VALUES(c,w,j,e,jsonb_build_object('first_name',left(p_payload->>'first_name',100),'last_name',left(p_payload->>'last_name',100),'email',e,'phone',left(p_payload->>'phone',40),'referral_source',referral,'sales_rep_name',sales_rep,'referral_source_other',referral_other)) RETURNING * INTO d;
   new_draft:=true;
   INSERT INTO public.journey_events(contact_id,journey_id,event_type,source,metadata,dedupe_key)
    VALUES(c,j,'vitality_started','website_vitality_assessment','{}','vitality_started:'||w) ON CONFLICT(dedupe_key) DO NOTHING;
   UPDATE public.contact_journey_steps SET status='in_progress',started_at=coalesce(started_at,now()),updated_at=now() WHERE journey_id=j AND step_key='vitality_assessment' AND status='pending';
  END IF;
  IF d.id IS NULL OR d.status<>'draft' THEN RETURN '{}'::jsonb; END IF;
  -- Start is the durable logical event, not a resend API. Existing drafts are untouched.
  IF p_action='start' AND NOT new_draft THEN RETURN '{}'::jsonb; END IF;
  IF p_payload ? 'request_id' THEN
   IF p_payload->>'request_id' !~ '^[a-f0-9-]{36}$' THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
   request_hash:=encode(extensions.digest(b||':'||(p_payload->>'request_id'),'sha256'),'hex');
   IF EXISTS(SELECT 1 FROM private.vitality_resume_mail_attempts WHERE request_key=request_hash) THEN RETURN '{}'::jsonb; END IF;
  END IF;
  SELECT * INTO lim FROM private.vitality_resume_rate_limits WHERE bucket=b FOR UPDATE;
  IF FOUND AND (lim.last_request>now()-interval '60 seconds' OR (lim.window_start>now()-interval '1 hour' AND lim.attempts>=3)) THEN RETURN '{}'::jsonb; END IF;
  INSERT INTO private.vitality_resume_rate_limits VALUES(b,now(),1,now())
   ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN private.vitality_resume_rate_limits.window_start>now()-interval '1 hour' THEN private.vitality_resume_rate_limits.attempts+1 ELSE 1 END,
    window_start=CASE WHEN private.vitality_resume_rate_limits.window_start>now()-interval '1 hour' THEN private.vitality_resume_rate_limits.window_start ELSE now() END,last_request=now();
  -- Reserve a send before network I/O. No raw credential or email body is persisted.
  INSERT INTO private.vitality_resume_mail_attempts(draft_id,purpose,credential_hash,expires_at,request_key,lead_status)
   VALUES(d.id,p_action,p_next_hash,now()+interval '30 days',request_hash,CASE WHEN new_draft AND p_payload->>'lead_owner'='edge' THEN 'dispatching' WHEN new_draft THEN 'legacy_browser' ELSE 'not_applicable' END) RETURNING * INTO m;
  RETURN jsonb_build_object('_inserted_lead',new_contact AND new_draft,'recipient',d.recipient,'mail_id',m.id,'start_identity',CASE WHEN new_draft AND p_payload->>'lead_owner'='edge' THEN d.identity ELSE NULL END);
 END IF;
 IF p_action IN ('mail_result','lead_result') THEN
  -- Lock the draft before its attempt in the same order as redeem/start.
  SELECT * INTO d FROM private.vitality_assessment_drafts WHERE id=(SELECT draft_id FROM private.vitality_resume_mail_attempts WHERE credential_hash=p_hash) FOR UPDATE;
  SELECT * INTO m FROM private.vitality_resume_mail_attempts WHERE credential_hash=p_hash FOR UPDATE;
  IF m.id IS NULL THEN RETURN '{}'::jsonb; END IF;
  IF p_action='lead_result' THEN
   IF m.lead_status='dispatching' AND p_payload->>'state' IN ('accepted','uncertain','failed') THEN
    UPDATE private.vitality_resume_mail_attempts SET lead_status=p_payload->>'state' WHERE id=m.id;
   END IF;
   RETURN '{}'::jsonb;
  END IF;
  IF m.delivery_state<>'dispatching' THEN RETURN '{}'::jsonb; END IF;
  IF p_payload->>'state' NOT IN ('accepted','uncertain','failed') THEN RAISE EXCEPTION 'Invalid delivery state' USING ERRCODE='22023'; END IF;
  UPDATE private.vitality_resume_mail_attempts SET delivery_state=p_payload->>'state',provider_id=CASE WHEN p_payload->>'provider_id' ~ '^[a-zA-Z0-9_-]{1,128}$' THEN p_payload->>'provider_id' ELSE NULL END,provider_status=CASE WHEN p_payload->>'provider_status' ~ '^[0-9]{3}$' THEN (p_payload->>'provider_status')::integer ELSE NULL END,updated_at=now() WHERE id=m.id AND delivery_state='dispatching';
  -- A definitive rejection never invalidates the previously usable link. Uncertain
  -- transport can have delivered; retain the issued credential instead of cancelling it.
  IF p_payload->>'state' IN ('accepted','uncertain') AND m.credential_state='pending' AND d.status='draft'
   AND m.id=(SELECT max(id) FROM private.vitality_resume_mail_attempts WHERE draft_id=d.id) THEN
   UPDATE private.vitality_assessment_drafts SET recovery_hash=m.credential_hash,recovery_expires_at=m.expires_at WHERE id=d.id;
   UPDATE private.vitality_resume_mail_attempts SET credential_state='superseded' WHERE draft_id=d.id AND id<m.id AND credential_state='pending';
  ELSIF p_payload->>'state'='failed' AND m.credential_state='pending' THEN
   UPDATE private.vitality_resume_mail_attempts SET credential_state='rejected' WHERE id=m.id;
  END IF;
  RETURN '{}'::jsonb;
 END IF;
 IF p_action='cancel_mail' THEN
  UPDATE private.vitality_assessment_drafts SET recovery_hash=NULL,recovery_expires_at=NULL WHERE recovery_hash=p_hash;
  RETURN '{}'::jsonb;
 END IF;
 IF p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Resume unavailable' USING ERRCODE='42501'; END IF;
 IF p_action='redeem' THEN
  SELECT * INTO d FROM private.vitality_assessment_drafts WHERE recovery_hash=p_hash OR id=(
   SELECT a.draft_id FROM private.vitality_resume_mail_attempts a WHERE a.credential_hash=p_hash AND a.credential_state='pending' AND a.delivery_state IN ('dispatching','accepted','uncertain') AND a.expires_at>now()
    AND a.id=(SELECT max(b.id) FROM private.vitality_resume_mail_attempts b WHERE b.draft_id=a.draft_id)) FOR UPDATE;
  IF d.id IS NULL OR (d.recovery_hash=p_hash AND (d.recovery_expires_at IS NULL OR d.recovery_expires_at<=now())) OR p_next_hash IS NULL OR p_next_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Resume unavailable' USING ERRCODE='42501'; END IF;
  IF d.status='completed' THEN RETURN jsonb_build_object('status','completed'); END IF;
  IF d.status<>'draft' THEN RETURN jsonb_build_object('status',d.status); END IF;
  UPDATE private.vitality_resume_mail_attempts SET credential_state=CASE WHEN credential_hash=p_hash THEN 'consumed' ELSE 'superseded' END,updated_at=now() WHERE draft_id=d.id AND (credential_hash=p_hash OR credential_state='pending');
  UPDATE private.vitality_assessment_drafts SET session_hash=p_next_hash,session_expires_at=now()+interval '30 days',recovery_hash=NULL,recovery_expires_at=NULL,verified_at=now() WHERE id=d.id RETURNING * INTO d;
 ELSE
  SELECT * INTO d FROM private.vitality_assessment_drafts WHERE session_hash=p_hash FOR UPDATE;
  IF d.id IS NULL OR d.session_expires_at<=now() OR d.verified_at IS NULL THEN RAISE EXCEPTION 'Resume unavailable' USING ERRCODE='42501'; END IF;
 END IF;
 IF p_payload ? 'draft_id' AND p_payload->>'draft_id' IS DISTINCT FROM d.id::text THEN RAISE EXCEPTION 'Resume unavailable' USING ERRCODE='42501'; END IF;
 IF d.status='completed' THEN RETURN jsonb_build_object('status','completed','draft_id',d.id); END IF;
 IF p_action='save' THEN
  IF d.status<>'draft' THEN RAISE EXCEPTION 'Assessment is locked' USING ERRCODE='55000'; END IF;
  s:=p_payload->'snapshot'; r:=(p_payload->>'revision')::integer;
  IF r IS DISTINCT FROM d.revision THEN RAISE EXCEPTION 'Revision conflict' USING ERRCODE='40001'; END IF;
  IF s IS NULL OR jsonb_typeof(s)<>'object' OR (s->>'version') IS DISTINCT FROM '1' OR jsonb_typeof(s->'fields') IS DISTINCT FROM 'object'
   OR length(s::text)>250000 OR NOT coalesce((s->>'section')::integer BETWEEN 0 AND 30,false) OR NOT coalesce((s->>'percent')::integer BETWEEN 0 AND 99,false)
   OR NOT coalesce(s->>'pathway' IN ('Adult','Child (ages 0–18)'),false) THEN RAISE EXCEPTION 'Invalid snapshot' USING ERRCODE='22023'; END IF;
  UPDATE private.vitality_assessment_drafts SET snapshot=s,revision=revision+1,updated_at=now(),session_expires_at=now()+interval '30 days' WHERE id=d.id RETURNING * INTO d;
  UPDATE public.workflow_records SET current_step=left(coalesce(s->>'section_label','assessment'),160),completion_percent=(s->>'percent')::integer,last_activity_at=now(),updated_at=now() WHERE id=d.workflow_id AND status<>'completed';
  UPDATE public.contact_journeys SET last_activity_at=now(),updated_at=now() WHERE id=d.journey_id;
 ELSIF p_action='prepare_final' THEN
  IF d.status<>'draft' THEN RETURN jsonb_build_object('status',d.status,'draft_id',d.id); END IF;
  IF (p_payload->>'revision')::integer IS DISTINCT FROM d.revision OR NOT coalesce(length(p_payload->>'form') BETWEEN 1 AND 500000,false) OR p_next_hash IS NULL OR p_next_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'Invalid finalization' USING ERRCODE='22023'; END IF;
  UPDATE private.vitality_assessment_drafts SET status='submitting',final_form=p_payload->>'form',dispatch_hash=p_next_hash,dispatched_at=now(),updated_at=now() WHERE id=d.id;
  -- Only this transaction returns permission to send. A retry never issues it twice.
  RETURN jsonb_build_object('status','dispatch','draft_id',d.id,'identity',d.identity);
 ELSIF p_action IN ('finish_final','uncertain_final') THEN
  IF d.status<>'submitting' OR d.dispatch_hash IS DISTINCT FROM p_next_hash THEN RAISE EXCEPTION 'Invalid finalization' USING ERRCODE='42501'; END IF;
  IF p_action='uncertain_final' THEN
   UPDATE private.vitality_assessment_drafts SET status='delivery_uncertain',updated_at=now() WHERE id=d.id;
   RETURN jsonb_build_object('status','delivery_uncertain');
  END IF;
  UPDATE private.vitality_assessment_drafts SET status='completed',completed_at=now(),updated_at=now(),snapshot=jsonb_set(snapshot,'{percent}','100'),dispatch_hash=NULL WHERE id=d.id;
  UPDATE public.workflow_records SET status='completed',current_step='complete',completion_percent=100,completed_at=now(),last_activity_at=now(),updated_at=now() WHERE id=d.workflow_id;
  UPDATE public.contact_journey_steps SET status='completed',completion_source='website_assessment',completed_at=now(),updated_at=now() WHERE journey_id=d.journey_id AND step_key='vitality_assessment' AND status<>'completed';
  INSERT INTO public.journey_events(contact_id,journey_id,event_type,source,metadata,dedupe_key)
   VALUES(d.contact_id,d.journey_id,'vitality_completed','website_vitality_assessment',jsonb_build_object('assessment_id',d.id),'vitality_completed:'||d.workflow_id) ON CONFLICT(dedupe_key) DO NOTHING;
  -- Preserve the existing assessment-derived tags, never accept arbitrary CRM tags.
  INSERT INTO public.contact_tags(contact_id,tag,source,rule_key,updated_at)
   SELECT d.contact_id,tag,'automatic','assessment-derived',now()
   FROM jsonb_array_elements_text(coalesce(p_payload->'derived_tags','[]'::jsonb)) AS tags(tag)
   WHERE tag IN ('concern:low-energy','concern:fatigue','concern:pain','concern:sleep','concern:stress','concern:digestion','concern:chronic-condition','goal:energy','goal:weight','goal:strength','goal:mobility','goal:longevity','goal:family-health')
   ON CONFLICT(contact_id,tag) DO NOTHING;
  INSERT INTO public.contact_activity(contact_id,activity_type,title,detail,metadata)
   VALUES(d.contact_id,'vitality_completed','Vitality Assessment completed','The Vitality Assessment was completed on the website.',jsonb_build_object('workflow_id',d.workflow_id,'journey_id',d.journey_id));
  RETURN jsonb_build_object('status','completed','draft_id',d.id);
 ELSIF p_action NOT IN ('read','redeem') THEN RAISE EXCEPTION 'Invalid action' USING ERRCODE='22023';
 END IF;
 IF d.status<>'draft' THEN RETURN jsonb_build_object('status',d.status,'draft_id',d.id); END IF;
 RETURN jsonb_build_object('status','draft','draft_id',d.id,'identity',d.identity,'snapshot',d.snapshot,'revision',d.revision,'expires_at',d.session_expires_at);
END;
$function$;

CREATE OR REPLACE FUNCTION public.vitality_resume_command(p_action text, p_hash text DEFAULT NULL::text, p_next_hash text DEFAULT NULL::text, p_payload jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE sql
 SET search_path TO ''
AS $function$SELECT private.vitality_resume_command(p_action,p_hash,p_next_hash,p_payload) - '_inserted_lead'$function$;

CREATE OR REPLACE FUNCTION public.affiliate_vitality_command(p_action text, p_hash text, p_next_hash text, p_payload jsonb DEFAULT '{}'::jsonb, p_touch_hash text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  result jsonb;
  did uuid;
  cid uuid;
  pin uuid;
  issued uuid;
  advocate uuid;
  receipt uuid;
begin
  if current_setting('role',true) is distinct from 'service_role' then
    raise exception 'referral_unavailable' using errcode='42501';
  end if;
  result:=private.vitality_resume_command(p_action,p_hash,p_next_hash,p_payload);
  if p_action='start' and result->>'mail_id' ~ '^[0-9]+$' then
    -- Bind only the actual draft reserved by this start, never an email lookup.
    select d.id,d.contact_id into strict did,cid
    from private.vitality_resume_mail_attempts a
    join private.vitality_assessment_drafts d on d.id=a.draft_id
    where a.id=(result->>'mail_id')::bigint and a.purpose='start'
      and a.credential_hash=p_next_hash and d.status='draft';

    -- Only the verified proxy channel supplies p_touch_hash. The form body
    -- cannot select an advocate. A website click can lead to this form too.
    select t.id,t.affiliate_user_id into issued,advocate
    from private.affiliate_touches t
    join private.affiliate_memberships m
      on m.user_id=t.affiliate_user_id and m.referral_profile_id=t.referral_profile_id
    where t.token_hash=p_touch_hash and t.revoked_at is null
      and t.created_at<=now() and t.expires_at>now()
      and private.affiliate_referral_authority(t.affiliate_user_id)
    for share of t,m;

    -- Freeze the original pin even for a direct visit. No adoption on retry.
    pin:=private.affiliate_pin_form('vitality-roadmap',did,
      case when issued is not null then p_touch_hash end);
    if result->'_inserted_lead'='true'::jsonb and issued is not null and exists (
      select 1 from private.affiliate_form_pins f
      join private.vitality_assessment_drafts d on d.id=f.source_record_id
      join public.contacts c on c.id=d.contact_id and c.record_kind='crm'
      where f.id=pin and f.source_surface='vitality-roadmap' and f.state='pending'
        and f.touch_id=issued and f.affiliate_user_id=advocate
        and d.id=did and c.id=cid
    ) then
      perform pg_advisory_xact_lock(hashtextextended('affiliate-owner:'||cid::text,0));
      if not exists(select 1 from private.affiliate_lead_owners where contact_id=cid)
         and not exists(select 1 from private.affiliate_conversions
           where contact_id=cid or form_pin_id=pin
              or (source_surface='vitality-roadmap' and source_record_id=did)) then
        insert into private.affiliate_conversions(
          source_surface,source_record_id,form_pin_id,contact_id,affiliate_user_id,state
        ) values ('vitality-roadmap',did,pin,cid,advocate,'assigned') returning id into receipt;
        insert into private.affiliate_lead_owners(
          contact_id,affiliate_user_id,source_surface,first_conversion_id
        ) values (cid,advocate,'vitality-roadmap',receipt);
        update private.affiliate_form_pins set state='converted' where id=pin;
      end if;
    end if;
  -- Keep the verified completion rule for existing contacts. The deployed
  -- conversion helper also recognizes the original receipt on retries.
 elsif p_action='finish_final' and result->>'status'='completed' and result->>'draft_id' ~ '^[a-fA-F0-9-]{36}$' then
  did:=(result->>'draft_id')::uuid;
  select d.contact_id into cid from private.vitality_assessment_drafts d where d.id=did and d.status='completed' and d.verified_at is not null;
  select id into pin from private.affiliate_form_pins where source_surface='vitality-roadmap' and source_record_id=did for update;
  if pin is not null and cid is not null and private.affiliate_referral_authority((select p.affiliate_user_id from private.affiliate_form_pins p where p.id=pin)) then
   update private.affiliate_form_pins set state='eligible' where id=pin and state='pending';
   perform private.affiliate_finish_conversion(pin,cid,did);
  end if;
 end if;
 return result - '_inserted_lead';
end;
$function$;

-- CREATE OR REPLACE preserves the existing ownership and service grants.
REVOKE ALL ON FUNCTION public.affiliate_vitality_command(text,text,text,jsonb,text),
  public.vitality_resume_command(text,text,text,jsonb),
  private.vitality_resume_command(text,text,text,jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.affiliate_vitality_command(text,text,text,jsonb,text),
  public.vitality_resume_command(text,text,text,jsonb),
  private.vitality_resume_command(text,text,text,jsonb) TO service_role;

commit;
