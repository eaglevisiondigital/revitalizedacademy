-- Coaching billing is independent of the agreement-gated Holistic Foundations plans.
-- This migration installs the lifecycle without enabling payments or creating a membership.
create table private.coaching_memberships (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id),
  payer_email text not null,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  provider_mode text not null check (provider_mode in ('sandbox','live')),
  country text not null,
  region text,
  amount_cents integer not null default 8900 check (amount_cents = 8900),
  currency text not null,
  status text not null default 'pending'
    check (status in ('pending','processing','active','retry_scheduled','payment_method_required','review','cancelled')),
  cycle integer not null default 1 check (cycle > 0),
  failed_payment_count integer not null default 0 check (failed_payment_count >= 0),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  billing_anchor_at timestamptz,
  billing_anchor_cycle integer,
  next_charge_at timestamptz,
  next_retry_at timestamptz,
  cancelled_at timestamptz,
  consent_at timestamptz,
  current_attempt_id uuid references private.nmi_payment_attempts(id),
  current_payment_tokenized boolean not null default false,
  last_paid_attempt_id uuid references private.nmi_payment_attempts(id),
  vault_id text,
  initial_transaction_id text,
  check ((country = 'US' and currency = 'USD')
    or (country = 'CA' and currency = 'CAD' and region is not null
      and region in ('AB','BC','MB','NB','NL','NS','NT','NU','ON','PE','SK','YT'))),
  check ((vault_id is null) = (initial_transaction_id is null))
);

create unique index coaching_memberships_one_open
  on private.coaching_memberships(contact_id) where status <> 'cancelled' or current_attempt_id is not null;
create index coaching_memberships_due
  on private.coaching_memberships(provider_mode, (coalesce(next_retry_at,next_charge_at)))
  where status in ('active','retry_scheduled');

alter table private.coaching_memberships enable row level security;
revoke all on private.coaching_memberships from public,anon,authenticated,service_role;
alter table private.nmi_payment_attempts add constraint nmi_attempt_coaching_membership_fk
  foreign key (membership_id) references private.coaching_memberships(id);

create function private.coaching_province(p_region text)
returns text language sql immutable set search_path='' as $$
  select case regexp_replace(
    translate(upper(trim(coalesce(p_region,''))), 'éèêëÉÈÊËîÎôÔ', 'EEEEEEEEIIOO'),
    '[^A-Z]','','g')
    when 'AB' then 'AB' when 'ALBERTA' then 'AB'
    when 'BC' then 'BC' when 'BRITISHCOLUMBIA' then 'BC' when 'COLOMBIEBRITANNIQUE' then 'BC'
    when 'MB' then 'MB' when 'MANITOBA' then 'MB'
    when 'NB' then 'NB' when 'NEWBRUNSWICK' then 'NB' when 'NOUVEAUBRUNSWICK' then 'NB'
    when 'NL' then 'NL' when 'NEWFOUNDLANDANDLABRADOR' then 'NL' when 'TERRENEUVEETLABRADOR' then 'NL'
    when 'NS' then 'NS' when 'NOVASCOTIA' then 'NS' when 'NOUVELLEECOSSE' then 'NS'
    when 'NT' then 'NT' when 'NWT' then 'NT' when 'NORTHWESTTERRITORIES' then 'NT'
      when 'TERRITOIRESDUNORDOUEST' then 'NT'
    when 'NU' then 'NU' when 'NUNAVUT' then 'NU'
    when 'ON' then 'ON' when 'ONTARIO' then 'ON'
    when 'PE' then 'PE' when 'PEI' then 'PE' when 'PRINCEEDWARDISLAND' then 'PE'
      when 'ILEDUPRINCEEDOUARD' then 'PE'
    when 'QC' then 'QC' when 'CAQC' then 'QC' when 'PQ' then 'QC' when 'QUEBEC' then 'QC'
    when 'SK' then 'SK' when 'SASKATCHEWAN' then 'SK'
    when 'YT' then 'YT' when 'YUKON' then 'YT' when 'YUKONTERRITORY' then 'YT'
  end;
$$;

create function private.coaching_summary(p_membership private.coaching_memberships)
returns jsonb language sql stable set search_path='' as $$
  select jsonb_build_object('id',p_membership.id,'status',p_membership.status,
    'country',p_membership.country,'region',p_membership.region,'currency',p_membership.currency,
    'amount_cents',p_membership.amount_cents,'provider_mode',p_membership.provider_mode,
    'failed_payment_count',p_membership.failed_payment_count,'next_charge_at',p_membership.next_charge_at,
    'next_retry_at',p_membership.next_retry_at,'started_at',p_membership.started_at,
    'cancelled_at',p_membership.cancelled_at);
$$;

create function public.staff_coaching_membership(p_action text,p_contact uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
  c public.contacts;
  m private.coaching_memberships;
  market text;
  province text;
begin
  if not private.can_manage_payment_contact(p_contact,p_action <> 'list') then
    raise exception 'Not authorized' using errcode='42501';
  end if;
  if p_action = 'list' then
    return coalesce((select jsonb_agg(private.coaching_summary(membership)||jsonb_build_object(
      'reversible_attempt_id',case when membership.status<>'processing' and not exists (
        select 1 from private.nmi_payment_attempts reversal
        where reversal.original_attempt_id=membership.last_paid_attempt_id and reversal.status<>'failed'
      ) then membership.last_paid_attempt_id end
    ) order by membership.created_at desc)
      from private.coaching_memberships membership where membership.contact_id=p_contact
        and membership.provider_mode=p_data->>'provider_mode'),'[]'::jsonb);
  end if;
  if p_action = 'create' then
    select * into strict c from public.contacts where id=p_contact for share;
    market:=private.normalized_contact_market(c.country);
    province:=case when market='CA' then private.coaching_province(c.state) end;
    if market is null or market not in ('CA','US') then raise exception 'coaching_market_unavailable'; end if;
    if market='CA' and province='QC' then raise exception 'coaching_quebec_unavailable'; end if;
    if market='CA' and province is null then raise exception 'coaching_province_required'; end if;
    if c.email is null or c.email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
      raise exception 'coaching_email_required';
    end if;
    insert into private.coaching_memberships(contact_id,payer_email,token_hash,provider_mode,country,region,currency)
      values(c.id,lower(c.email),p_data->>'token_hash',p_data->>'provider_mode',market,province,
        case when market='CA' then 'CAD' else 'USD' end)
      on conflict (contact_id) where status <> 'cancelled' or current_attempt_id is not null
      do nothing returning * into m;
    if not found then
      if exists (
        select 1 from private.coaching_memberships previous where previous.contact_id=p_contact
          and previous.status='cancelled' and previous.current_attempt_id is not null
      ) then raise exception 'payment_processing'; end if;
      raise exception 'coaching_membership_exists';
    end if;
  elsif p_action in ('link','cancel') then
    select * into m from private.coaching_memberships
      where id=(p_data->>'membership_id')::uuid and contact_id=p_contact
        and provider_mode=p_data->>'provider_mode' for update;
    if not found then raise exception 'link_unavailable'; end if;
    if p_action='link' then
      if m.status='cancelled' then raise exception 'link_unavailable'; end if;
      if m.status='processing' then raise exception 'payment_processing'; end if;
      update private.coaching_memberships set token_hash=p_data->>'token_hash' where id=m.id returning * into m;
    elsif m.status<>'cancelled' then
      if m.status='processing' then raise exception 'payment_processing'; end if;
      update private.coaching_memberships set status='cancelled',cancelled_at=now(),
        next_charge_at=null,next_retry_at=null,vault_id=null,initial_transaction_id=null,
        current_attempt_id=(select id from private.nmi_payment_attempts
          where id=m.current_attempt_id and status in ('processing','review'))
        where id=m.id returning * into m;
    end if;
  else
    raise exception 'invalid_request';
  end if;
  return private.coaching_summary(m);
end;
$$;

create function public.coaching_membership_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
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
    region=province,current_payment_tokenized=(p_action='token_claim'),consent_at=case when p_action='token_claim' then now() else consent_at end
    where id=m.id returning * into m;
  return jsonb_build_object('attempt',to_jsonb(a),'payer_email',m.payer_email,'country',m.country,
    'region',m.region,'vault_id',m.vault_id,'initial_transaction_id',m.initial_transaction_id,
    'tokenized',p_action='token_claim');
end;
$$;

create function private.coaching_payment_outcome()
returns trigger language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  m private.coaching_memberships;
  paid_at timestamptz;
  anchor_at timestamptz;
  anchor_cycle integer;
  next_due timestamptz;
  failures integer;
  retry_at timestamptz;
begin
  if new.membership_id is null or new.status='processing' then return new; end if;
  select * into strict m from private.coaching_memberships where id=new.membership_id for update;
  if m.status='cancelled' then
    if m.current_attempt_id=new.id and new.status in ('succeeded','failed') then
      update private.coaching_memberships set current_attempt_id=null,current_payment_tokenized=false where id=m.id;
    end if;
    return new;
  end if;
  if new.purpose in ('refund','void') then
    if new.status='succeeded' and m.last_paid_attempt_id=new.original_attempt_id
      and m.current_attempt_id is null then
      update private.coaching_memberships set status='review',next_charge_at=null,next_retry_at=null where id=m.id;
    end if;
    return new;
  end if;
  if m.current_attempt_id is distinct from new.id or m.cycle is distinct from new.membership_cycle then
    return new;
  end if;
  if new.status='review' then
    update private.coaching_memberships set status='review',next_retry_at=null where id=m.id;
  elsif new.status='failed' then
    failures:=m.failed_payment_count+1;
    if m.vault_id is not null and not m.current_payment_tokenized and failures<3 and coalesce(new.failure_code,'') not in ('nmi_261','nmi_262','nmi_263') then
      retry_at:=now()+case when failures=1 and coalesce(new.failure_code,'')<>'nmi_264' then interval '1 day' else interval '3 days' end;
    end if;
    update private.coaching_memberships set
      status=case when retry_at is null then 'payment_method_required' else 'retry_scheduled' end,
      failed_payment_count=failures,next_retry_at=retry_at,current_attempt_id=null,current_payment_tokenized=false where id=m.id;
  elsif new.status='succeeded' then
    if new.provider_transaction_id is null or
      (m.current_payment_tokenized and new.vault_id is null) or
      (not m.current_payment_tokenized and m.vault_id is null) then
      update private.coaching_memberships set status='review',next_retry_at=null where id=m.id;
      return new;
    end if;
    paid_at:=coalesce(new.occurred_at,now());
    anchor_at:=coalesce(m.billing_anchor_at,paid_at);
    anchor_cycle:=coalesce(m.billing_anchor_cycle,m.cycle);
    next_due:=anchor_at+make_interval(months => m.cycle-anchor_cycle+1);
    if next_due<=greatest(paid_at,now()) then
      anchor_at:=greatest(paid_at,now());
      anchor_cycle:=m.cycle;
      next_due:=anchor_at+interval '1 month';
    end if;
    update private.coaching_memberships set status='active',current_attempt_id=null,current_payment_tokenized=false,
      last_paid_attempt_id=new.id,started_at=coalesce(started_at,paid_at),cycle=m.cycle+1,
      billing_anchor_at=anchor_at,billing_anchor_cycle=anchor_cycle,
      next_charge_at=next_due,next_retry_at=null,failed_payment_count=0,
      vault_id=coalesce(new.vault_id,m.vault_id),
      initial_transaction_id=case when m.current_payment_tokenized
        then new.provider_transaction_id else m.initial_transaction_id end
      where id=m.id;
  end if;
  return new;
end;
$$;

create trigger coaching_membership_payment_outcome after update on private.nmi_payment_attempts
  for each row when (old.status is distinct from new.status or old.vault_id is distinct from new.vault_id)
  execute function private.coaching_payment_outcome();

revoke all on function private.coaching_province(text),private.coaching_summary(private.coaching_memberships),
  private.coaching_payment_outcome() from public,anon,authenticated,service_role;
revoke all on function public.coaching_membership_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.coaching_membership_command(text,jsonb) to service_role;
revoke all on function public.staff_coaching_membership(text,uuid,jsonb) from public,anon,service_role;
grant execute on function public.staff_coaching_membership(text,uuid,jsonb) to authenticated;
