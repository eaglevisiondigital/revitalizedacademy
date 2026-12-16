begin;

-- A one-off is a single-line invoice, independent of enrollment and its access gates.
-- A staff checkout reference is distinct from the private request's payer token.
alter table private.payment_invoices
  add column one_off boolean not null default false,
  add column payer_created boolean not null default false,
  add column checkout_by uuid references auth.users(id),
  add column checkout_hash text unique check (checkout_hash ~ '^[a-f0-9]{64}$'),
  add constraint one_off_checkout_origin check (
    (checkout_by is null and checkout_hash is null)
    or (one_off and checkout_by is not null and checkout_hash is not null and payment_request_id is not null)
  );

alter function private.rva_billing_invoice_snapshot(private.payment_invoices, private.payment_requests)
  rename to rva_invoice_snapshot_core;

create function private.rva_billing_invoice_snapshot(v private.payment_invoices, r private.payment_requests)
returns jsonb language plpgsql stable set search_path='' as $$
declare snapshot jsonb := private.rva_invoice_snapshot_core(v,r);
begin
  if not coalesce(v.one_off,false) then return snapshot; end if;
  return snapshot || jsonb_build_object(
    'kind','one_off',
    'can_edit',false,
    'delivery_method',case when v.checkout_by is not null then 'checkout' when v.sent_at is not null then 'email' end,
    'can_checkout',coalesce(
      (v.send_started_at is null and (snapshot->>'can_send')::boolean)
      or (v.checkout_by is not null and (r.expires_at is null or r.expires_at>now()) and r.provider_mode='sandbox'
        and r.status not in ('refunded','voided','review') and snapshot->>'status' in ('sent','overdue','partially_paid','payment_failed')),false)
  );
end;
$$;

alter function public.payment_invoice_command(text,jsonb) set schema private;
revoke all on function private.payment_invoice_command(text,jsonb),
  private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
  from public,anon,authenticated,service_role;

create function public.payment_invoice_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  contact uuid := (p_data->>'contact_id')::uuid;
  request_nonce uuid := (p_data->>'nonce')::uuid;
  payer jsonb := p_data->'payer';
  first_name_input text := trim(payer->>'first_name');
  last_name_input text := trim(payer->>'last_name');
  email_input text := lower(trim(payer->>'email'));
  staff_scope text;
  v private.payment_invoices;
  r private.payment_requests;
  result jsonb;
  job jsonb;
begin
  if p_action not in ('one_off','checkout_context','checkout','staff_checkout_access') then
    return private.payment_invoice_command(p_action,p_data);
  end if;

  select contact_scope into staff_scope from public.staff_access
    where user_id=actor and status='active' and contact_scope<>'none'
      and (role<>'coach' or onboarding_status='complete') and private.staff_has_permission(actor,'finance.manage');
  if not found then raise exception 'invoice_not_available' using errcode='42501'; end if;

  if p_action='one_off' then
    if (contact is null) = (payer is null) or request_nonce is null
      or jsonb_array_length(p_data->'line_items') is distinct from 1 then raise exception 'invalid_invoice'; end if;
    -- Serialize retries before either the contact or invoice is created.
    perform pg_advisory_xact_lock(hashtextextended(actor::text||request_nonce::text, 0));
    select * into v from private.payment_invoices where created_by=actor and nonce=request_nonce for update;
    if found and (not v.one_off or v.payer_created<>(payer is not null)) then raise exception 'invalid_invoice'; end if;
    if payer is not null then
      if not private.staff_has_permission(actor,'crm.manage') then
        raise exception 'invoice_not_available' using errcode='42501';
      end if;
      if coalesce(length(first_name_input),0) not between 1 and 100
        or coalesce(length(last_name_input),0) not between 1 and 100
        or coalesce(length(email_input),0) not between 3 and 254
        or email_input !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
        raise exception 'invoice_payer_unavailable';
      end if;
      if v.id is null then
        -- Never silently attach to an existing email, merge records, or reassign a client.
        insert into public.contacts(first_name,last_name,email,country,assigned_to,first_source,last_source)
          values(first_name_input,last_name_input,email_input,'CA',
            case when staff_scope='assigned' then actor end,'manual','manual')
          on conflict do nothing returning id into contact;
        if contact is null then raise exception 'invoice_payer_unavailable'; end if;
      else
        select id into contact from public.contacts where id=v.contact_id
          and (first_name,last_name,lower(email))=(first_name_input,last_name_input,email_input);
        if contact is null then raise exception 'invalid_invoice'; end if;
      end if;
    end if;

    -- Reuse the invoice's scoped market, amount and replay checks. Roll back the
    -- new contact too if any validation fails. Do not reset due dates on retry.
    result := private.payment_invoice_command('create',jsonb_build_object(
      'actor_id',actor,'contact_id',contact,'nonce',request_nonce,
      'line_items',p_data->'line_items','due_date',coalesce(v.due_date,current_date)));
    if v.id is null then
      update private.payment_invoices set one_off=true,payer_created=(payer is not null)
        where id=(result->>'id')::uuid returning * into v;
      return private.rva_billing_invoice_snapshot(v,r);
    end if;
    return result;
  end if;

  if p_action='staff_checkout_access' then
    -- Called by the verified server for every staff summary, quote and charge.
    select pr.* into r from private.payment_requests pr
      join private.payment_invoices i on i.payment_request_id=pr.id and i.contact_id=pr.contact_id
      where i.checkout_hash=p_data->>'checkout_hash' and i.one_off and i.voided_at is null
        and pr.product='custom' and pr.plan='one_time' and pr.provider_mode='sandbox'
        and pr.merchant_route='CA_NMI' and (pr.expires_at is null or pr.expires_at>now())
        and private.staff_action_allowed(actor,'finance.manage',i.contact_id);
    if not found then raise exception 'link_unavailable' using errcode='42501'; end if;
    return jsonb_build_object('token_hash',r.token_hash);
  end if;

  select * into v from private.payment_invoices where id=(p_data->>'invoice_id')::uuid
    and one_off and private.staff_action_allowed(actor,'finance.manage',contact_id) for update;
  if not found then raise exception 'invoice_not_available' using errcode='42501'; end if;
  select * into r from private.payment_requests where id=v.payment_request_id for update;
  result := private.rva_billing_invoice_snapshot(v,r);
  if result->'can_checkout' is distinct from 'true'::jsonb then raise exception 'invoice_locked'; end if;
  if p_action='checkout_context' then
    if r.id is not null then return jsonb_build_object('payer_email',r.payer_email); end if;
    return private.payment_invoice_command('delivery_context',p_data);
  end if;
  if p_data->>'provider_mode' is distinct from 'sandbox' or p_data->>'checkout_hash' is null
    or p_data->>'checkout_hash'=p_data->>'token_hash' then raise exception 'invalid_invoice'; end if;
  if r.id is null then
    -- Publish to the staff checkout atomically. Never mark an email as delivered.
    job := private.payment_invoice_command('claim_send',p_data);
    update private.payment_invoices set checkout_by=actor,checkout_hash=p_data->>'checkout_hash',
      sent_at=now(),send_claim_id=null,send_claimed_at=null
      where id=v.id and send_claim_id=(job->>'claim_id')::uuid;
    if not found then raise exception 'invoice_locked'; end if;
  elsif (v.checkout_hash,r.token_hash,r.payer_email) is distinct from
    (p_data->>'checkout_hash',p_data->>'token_hash',p_data->>'payer_email') then
    raise exception 'invoice_locked';
  end if;
  return jsonb_build_object('id',v.id);
end;
$$;
revoke all on function public.payment_invoice_command(text,jsonb) from public,anon,authenticated;
grant execute on function public.payment_invoice_command(text,jsonb) to service_role;
commit;
