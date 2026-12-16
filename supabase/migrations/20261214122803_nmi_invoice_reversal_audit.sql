-- Keep the original gateway and ledger behavior. Record the staff instruction in the same
-- transaction that reserves the reversal, before any request leaves the server.
alter table private.nmi_payment_attempts
  add column reversal_actor_id uuid,
  add column reversal_actor_name text,
  add column reversal_reason text,
  add column reversal_reason_category text,
  add constraint nmi_reversal_audit_fields check (
    (reversal_actor_id is null and reversal_actor_name is null and reversal_reason is null)
    or (original_attempt_id is not null and reversal_actor_id is not null and reversal_reason is not null
      and length(reversal_reason) between 3 and 240 and reversal_reason !~ '[[:cntrl:]]')
  ),
  add constraint nmi_reversal_reason_category check (
    reversal_reason_category is null or (original_attempt_id is not null and status = 'failed'
      and reversal_reason_category in ('already_voided', 'already_refunded', 'not_settled', 'settled', 'declined'))
  );

alter function public.nmi_payment_command(text, jsonb) set schema private;
alter function private.nmi_payment_command(text, jsonb) rename to nmi_payment_command_core;
revoke all on function private.nmi_payment_command_core(text, jsonb) from public, anon, authenticated, service_role;

create function public.nmi_payment_command(p_action text, p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  result jsonb;
  attempt_id uuid;
  issuer uuid;
  reason text;
  category text := p_data->>'reason_category';
begin
  if p_action = 'reversal_claim' then
    reason := btrim(p_data->>'reason');
    if coalesce(jsonb_typeof(p_data->'reason') <> 'string', true)
      or length(reason) not between 3 and 240 or reason ~ '[[:cntrl:]]' then
      raise exception 'invalid_reversal_reason';
    end if;

    result := private.nmi_payment_command_core(p_action, p_data);
    issuer := (p_data->>'actor_id')::uuid;
    update private.nmi_payment_attempts a
      set reversal_actor_id = issuer, reversal_reason = reason,
        reversal_actor_name = (select nullif(btrim(s.display_name), '') from public.staff_access s where s.user_id = issuer)
      where a.id = (result->>'id')::uuid;
    return result;
  end if;

  result := private.nmi_payment_command_core(p_action, p_data);
  if p_data->>'status' is distinct from 'failed' or category is null
    or category not in ('already_voided', 'already_refunded', 'not_settled', 'settled', 'declined') then
    return result;
  end if;

  if p_action = 'outcome' then
    attempt_id := (result->>'id')::uuid;
  elsif p_action = 'webhook' and result->>'matched' = 'true' then
    select w.attempt_id into attempt_id
    from private.nmi_webhook_inbox w
    where w.provider_mode = p_data->>'provider_mode' and w.event_id = p_data->>'event_id'
      and w.outcome = 'failed';
  end if;

  if attempt_id is not null then
    update private.nmi_payment_attempts a
      set reversal_reason_category = category
      where a.id = attempt_id and a.original_attempt_id is not null and a.status = 'failed'
        and (a.reversal_reason_category is null or a.reversal_reason_category = 'declined');
    if p_action = 'outcome' then
      result := result || jsonb_build_object('reversal_reason_category', (
        select a.reversal_reason_category from private.nmi_payment_attempts a where a.id = attempt_id
      ));
    end if;
  end if;
  return result;
end;
$$;

revoke all on function public.nmi_payment_command(text, jsonb) from public, anon, authenticated;
grant execute on function public.nmi_payment_command(text, jsonb) to service_role;

-- An invoice can reverse its first successful installment at most once. A failed attempt
-- preserves its history and remains eligible for a different action or a later retry.
create function private.invoice_reversal_attempt_id(p_request uuid)
returns uuid language sql stable set search_path = '' as $$
  select a.id
  from private.nmi_payment_attempts a
  join private.payment_installments i on i.id = a.installment_id and i.request_id = p_request
  where a.payment_request_id = p_request and i.number = 1 and a.purpose = 'sale' and a.status = 'succeeded'
    and not exists (
      select 1 from private.nmi_payment_attempts reversal
      where reversal.original_attempt_id = a.id and reversal.status in ('processing', 'review', 'succeeded')
    );
$$;

create function private.invoice_reversal_history(p_request uuid)
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'purpose', a.purpose, 'status', a.status, 'issued_by', a.reversal_actor_id,
    'issued_by_name', a.reversal_actor_name, 'issued_at', a.created_at,
    'amount_cents', a.amount_cents, 'currency', a.currency, 'reason', a.reversal_reason,
    'reason_category', case when a.status = 'failed' then coalesce(a.reversal_reason_category, 'declined') end
  ) order by a.created_at desc, a.id desc), '[]'::jsonb)
  from private.nmi_payment_attempts a
  where a.payment_request_id = p_request and a.original_attempt_id is not null;
$$;

revoke all on function private.invoice_reversal_attempt_id(uuid), private.invoice_reversal_history(uuid)
  from public, anon, authenticated, service_role;
