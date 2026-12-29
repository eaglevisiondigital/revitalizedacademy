-- One atomic release for the independent Canadian monthly coaching route.
-- No existing agreement or member may be repriced. No new grant, charge or enrollment.
DO $release$
BEGIN
  PERFORM set_config('lock_timeout','2s',true);
  IF current_user <> 'postgres' OR NOT EXISTS (
    SELECT FROM public.app_runtime_config WHERE config_key='client_onboarding' AND active
      AND config_value->>'origin'='https://revitalizedacademy.com'
  ) OR NOT EXISTS (SELECT FROM private.payment_configuration WHERE singleton AND enabled AND provider_mode='live')
    THEN RAISE EXCEPTION 'Wrong site or configuration'; END IF;

  LOCK TABLE private.coaching_memberships IN ACCESS EXCLUSIVE MODE;
  IF EXISTS (SELECT FROM private.coaching_memberships)
     OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='private.coaching_memberships'::regclass
          AND conname='coaching_memberships_amount_cents_check' AND convalidated
          AND pg_get_constraintdef(oid)='CHECK ((amount_cents = 8900))')
     OR NOT EXISTS (SELECT FROM pg_proc WHERE oid='public.coaching_membership_command(text,jsonb)'::regprocedure
          AND md5(prosrc)='f5a5bccc7142c6f5b3019e47f02f617a' AND prosecdef)
  THEN RAISE EXCEPTION 'Review existing memberships or changed billing rules'; END IF;

  ALTER TABLE private.coaching_memberships
    ADD COLUMN saved_method_consent_at timestamptz,
    ADD COLUMN consent_user_id uuid REFERENCES auth.users(id),
    ADD CONSTRAINT coaching_cad_terms CHECK (amount_cents=9900
       AND (provider_mode<>'live' OR (country='CA' AND currency='CAD'))),
    ALTER COLUMN amount_cents SET DEFAULT 9900;
  ALTER TABLE private.coaching_memberships DROP CONSTRAINT coaching_memberships_amount_cents_check;
  ALTER TABLE private.coaching_memberships RENAME CONSTRAINT coaching_cad_terms TO coaching_memberships_amount_cents_check;
  CREATE OR REPLACE FUNCTION public.coaching_membership_command(p_action text, p_data jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m private.coaching_memberships;
  c public.contacts;
  a private.nmi_payment_attempts;
  market text;
  province text;
begin
  if p_action='due_claim' then
    select row.* into m from private.coaching_memberships row
      where row.provider_mode=p_data->>'provider_mode'
      and (row.provider_mode='live' or (p_data->'sandbox_recipients') ? row.payer_email) and (
        (row.status='active' and row.next_charge_at<=now()) or
        (row.status='retry_scheduled' and row.next_retry_at<=now())
      ) order by coalesce(row.next_retry_at,row.next_charge_at),row.id
      limit 1 for update skip locked;
    if not found then return null; end if;
  else
    select * into m from private.coaching_memberships
      where token_hash=p_data->>'token_hash' and provider_mode=p_data->>'provider_mode' for update;
    if not found then raise exception 'link_unavailable'; end if;
    if p_action='summary' then return private.coaching_summary(m); end if;
    if p_action='cancel' then
      if lower(p_data->>'actor_email') is distinct from m.payer_email then
        raise exception 'verified_sign_in_required';
      end if;
      if m.status='processing' then raise exception 'payment_processing'; end if;
      if m.status<>'cancelled' then
        update private.coaching_memberships set status='cancelled',cancelled_at=now(),
          next_charge_at=null,next_retry_at=null,vault_id=null,initial_transaction_id=null,
          current_attempt_id=(select id from private.nmi_payment_attempts
            where id=m.current_attempt_id and status in ('processing','review'))
          where id=m.id returning * into m;
      end if;
      return private.coaching_summary(m);
    end if;
    if p_action not in ('checkout','token_claim') then raise exception 'invalid_request'; end if;
    if m.status not in ('pending','retry_scheduled','payment_method_required') then
      raise exception 'nothing_due';
    end if;
  end if;

  IF m.provider_mode='live' THEN
    IF m.amount_cents IS DISTINCT FROM 9900 OR m.country<>'CA' OR m.currency<>'CAD'
      THEN RAISE EXCEPTION 'coaching_market_unavailable'; END IF;
    IF p_action='due_claim' THEN
      IF m.consent_at IS NULL OR m.saved_method_consent_at IS NULL OR m.consent_user_id IS NULL
          OR m.vault_id IS NULL OR m.initial_transaction_id IS NULL OR m.cycle<2
          OR NOT EXISTS (SELECT FROM auth.users u WHERE u.id=m.consent_user_id
                       AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=m.payer_email)
      THEN
        UPDATE private.coaching_memberships SET status='review',next_retry_at=NULL WHERE id=m.id;
        RETURN NULL;
      END IF;
    ELSE
      IF p_data->'consent' IS DISTINCT FROM 'true'::jsonb
        OR p_data->'saved_method_consent' IS DISTINCT FROM 'true'::jsonb
        THEN RAISE EXCEPTION 'consent_required'; END IF;
      IF lower(p_data->>'actor_email') IS DISTINCT FROM m.payer_email
        OR NOT EXISTS (SELECT FROM auth.users u WHERE u.id=(p_data->>'actor_id')::uuid
            AND u.email_confirmed_at IS NOT NULL AND lower(u.email)=m.payer_email
            AND (m.consent_user_id IS NULL OR u.id=m.consent_user_id))
        THEN RAISE EXCEPTION 'verified_sign_in_required'; END IF;
    END IF;
  END IF;

  select * into strict c from public.contacts where id=m.contact_id for share;
  market:=private.normalized_contact_market(c.country);
  province:=case when market='CA' then private.coaching_province(c.state) end;
  if p_action='due_claim' and (
    market is distinct from m.country or (market='CA' and (province is null or province='QC'))
      or lower(c.email) is distinct from m.payer_email
  ) then
    update private.coaching_memberships set status='review',next_retry_at=null where id=m.id;
    return null;
  end if;
  if market is distinct from m.country then raise exception 'coaching_market_unavailable'; end if;
  if market='CA' and province='QC' then raise exception 'coaching_quebec_unavailable'; end if;
  if market='CA' and province is null then raise exception 'coaching_province_required'; end if;
  if lower(c.email) is distinct from m.payer_email then raise exception 'link_unavailable'; end if;
  if p_action='checkout' then
    return private.coaching_summary(m)||jsonb_build_object('region',province,'payer_email',m.payer_email);
  end if;
  if p_action='token_claim' then
    if p_data->>'consent' is distinct from 'true' then raise exception 'consent_required'; end if;
    if p_data->>'country' is distinct from market then raise exception 'coaching_market_unavailable'; end if;
    if market='CA' and private.coaching_province(p_data->>'region')='QC' then
      raise exception 'coaching_quebec_unavailable';
    end if;
    if market='CA' and private.coaching_province(p_data->>'region') is distinct from province then
      raise exception 'coaching_province_mismatch';
    end if;
  end if;

  a:=private.nmi_claim_attempt(m.contact_id,null,null,m.id,
    case when m.cycle=1 then 'membership_start' else 'membership_renewal' end,
    m.provider_mode,m.currency,m.amount_cents,null,m.cycle);
  update private.coaching_memberships set status='processing',current_attempt_id=a.id,
    saved_method_consent_at=CASE WHEN p_action='token_claim' AND m.provider_mode='live' THEN now() ELSE saved_method_consent_at END,
    consent_user_id=CASE WHEN p_action='token_claim' AND m.provider_mode='live' THEN (p_data->>'actor_id')::uuid ELSE consent_user_id END,
    region=province,current_payment_tokenized=(p_action='token_claim'),consent_at=case when p_action='token_claim' then now() else consent_at end
    where id=m.id returning * into m;
  return jsonb_build_object('attempt',to_jsonb(a),'payer_email',m.payer_email,'country',m.country,
    'region',m.region,'vault_id',m.vault_id,'initial_transaction_id',m.initial_transaction_id,
    'tokenized',p_action='token_claim');
end;
$function$;
END
$release$;
