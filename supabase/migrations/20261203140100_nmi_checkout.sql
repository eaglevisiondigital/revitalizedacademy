-- NMI links carry a currency-specific route. Existing checkout rows keep their route.
alter table private.payment_requests drop constraint payment_requests_check;
alter table private.payment_requests add constraint payment_requests_market_route check (
  (country = 'CA' and currency = 'CAD' and merchant_route = 'CA_AUTHORIZE_NET') or
  (country = 'US' and currency = 'USD' and merchant_route = 'US_AUTHORIZE_NET') or
  (country = 'GB' and currency = 'GBP' and merchant_route = 'GB_PAYMENT_PROVIDER_PENDING') or
  (plan = 'one_time' and country = 'CA' and currency = 'CAD' and merchant_route = 'CA_NMI') or
  (plan = 'one_time' and country = 'US' and currency = 'USD' and merchant_route = 'US_NMI')
);

create function public.nmi_checkout_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  request private.payment_requests;
  installment private.payment_installments;
  attempt private.nmi_payment_attempts;
  actor_id uuid := (p_data->>'actor_id')::uuid;
  checkout jsonb;
begin
  if p_action not in ('context', 'claim') then raise exception 'invalid_request'; end if;

  select * into request from private.payment_requests
    where token_hash = p_data->>'token_hash' for update;
  if request.id is null or request.expires_at <= now()
    or request.merchant_route not in ('CA_NMI', 'US_NMI')
    or request.provider_mode is distinct from p_data->>'provider_mode'
    or (actor_id is not null and lower(coalesce(p_data->>'actor_email', '')) <> lower(request.payer_email)
      and not exists (select 1 from public.profiles where user_id = actor_id and contact_id = request.contact_id)) then
    raise exception 'link_unavailable';
  end if;
  if request.status = 'review' then raise exception 'payment_processing'; end if;

  select * into installment from private.payment_installments where request_id = request.id
    and status not in ('paid', 'settled', 'refunded', 'voided') order by number limit 1 for update;
  if installment.id is null or installment.due_at > now() then raise exception 'nothing_due'; end if;
  if installment.status not in ('pending', 'failed', 'past_due') then raise exception 'payment_processing'; end if;

  checkout := jsonb_build_object('currency', request.currency, 'payer_email', request.payer_email,
    'description', request.description, 'amount_cents', installment.amount_cents);
  if p_action = 'context' then return checkout; end if;
  if p_data->>'consent_version' is distinct from 'payments-v1' then raise exception 'consent_required'; end if;

  select * into attempt from private.nmi_claim_attempt(request.contact_id, request.id, installment.id,
    null, 'sale', request.provider_mode, request.currency, installment.amount_cents);
  update private.payment_requests set consent_at = now(), consent_version = 'payments-v1', status = 'pending'
    where id = request.id;
  update private.payment_installments set status = 'processing' where id = installment.id;
  return checkout || jsonb_build_object('attempt', to_jsonb(attempt));
end;
$$;

revoke all on function public.nmi_checkout_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.nmi_checkout_command(text, jsonb) to service_role;
