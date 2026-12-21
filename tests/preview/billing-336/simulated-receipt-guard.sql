-- Dedicated #350 TEST only. Requires one already captured worker simulation.
-- No reversal request, reason, claim, outcome, provider or email transport.
-- Context checks take short row locks. No fixture creation or data changes.
do $proof$
declare
  sample record;
  args jsonb;
  stack text;
  route text;
  guard text;
  entry jsonb;
begin
  if private.billing_test_receipt_enabled() is not true then
    raise exception 'Isolated TEST billing preview #350 required';
  end if;
  select a.id as attempt_id, s.id as subscription_id, c.id as contact_id, c.assigned_to as actor,
    n.payer_email, private.rva_billing_invoice_snapshot(i,null::private.payment_requests) as invoice
    into strict sample
  from private.billing_test_subscription_receipts q
    join private.nmi_payment_attempts a on a.id=q.attempt_id
    join private.payment_invoices i on i.id=q.invoice_id and i.contact_id=a.contact_id
    join private.nmi_billing_history h on h.id=i.subscription_payment_id and h.attempt_id=a.id
    join public.membership_subscriptions s on s.id=a.billing_subscription_id and s.id=h.subscription_id
    join public.client_memberships m on m.id=s.membership_id and m.primary_contact_id=s.contact_id
    join public.contacts c on c.id=a.contact_id and c.id=s.contact_id
    join private.nmi_billing_schedules n on n.subscription_id=s.id and n.payer_email=c.email
    join private.billing_test_usd_fixture f on f.active and f.contact_id=c.id and f.payer_email=n.payer_email
  where s.metadata->>'purpose'='rva-350-worker-capture' and s.metadata=m.metadata
    and a.reference='test-receipt-'||(s.metadata->>'run')
    and a.provider_mode='sandbox' and a.status='succeeded' and a.original_attempt_id is null
    and a.currency='CAD' and a.amount_cents=i.total_cents and a.amount_cents=9900
    and q.captured_at is not null and i.paid_at is not null and i.voided_at is null
    and i.payment_request_id is null and private.staff_action_allowed(c.assigned_to,'finance.manage',c.id);

  select p into strict entry from jsonb_array_elements(private.billing_subscription_payments(sample.subscription_id)) p
    where p->>'attempt_id'=sample.attempt_id::text;
  if private.billing_test_simulated_receipt(sample.attempt_id) is not true
    or (entry @> '{"method":"simulation","can_refund":false}') is not true
    or (sample.invoice @> '{"status":"paid","kind":"subscription","can_refund":false,"can_void":false,
      "can_reverse_void":false,"can_checkout":false,"payments":[{"method":"simulation"}]}') is not true
    or exists(select from private.nmi_payment_attempts where original_attempt_id=sample.attempt_id)
  then raise exception 'Simulation no longer read-only'; end if;

  -- Both service entry points must stop in the same command before delegation.
  -- A permission error unrelated to the simulation is not a passing result.
  args:=jsonb_build_object('actor_id',sample.actor,'contact_id',sample.contact_id,
    'subscription_id',sample.subscription_id,'attempt_id',sample.attempt_id,
    'sandbox_recipients',jsonb_build_array(sample.payer_email),'provider_mode','sandbox');
  foreach route in array array['managed','refund','void'] loop
    begin
      if route='managed' then
        perform public.nmi_billing_subscription_command('staff_refund_context',args);
      else
        perform public.nmi_payment_command('reversal_context',args||jsonb_build_object('purpose',route));
      end if;
      raise exception 'Simulation reached a usable reversal context';
    exception when insufficient_privilege then
      get stacked diagnostics stack = pg_exception_context;
      if sqlerrm <> 'reversal_not_available' or position('billing_test_nmi_command(text,jsonb)' in stack)=0
        or position('nmi_payment_command_core' in stack)>0
      then raise; end if;
    end;
  end loop;

  -- Verify the shared claim guard statically. Never submit a claim as a test.
  select prosrc into strict guard from pg_proc where oid='private.billing_test_nmi_command(text,jsonb)'::regprocedure;
  if guard not like '%if p_action in (''reversal_context'',''reversal_claim'') then%if private.billing_test_simulated_receipt(original.id) then%raise exception ''reversal_not_available''%private.billing_test_original_nmi_command(p_action,p_data)%'
    or has_function_privilege('service_role','private.billing_test_original_nmi_command(text,jsonb)','execute')
    or has_function_privilege('service_role','private.nmi_payment_command_core(text,jsonb)','execute')
    or has_function_privilege('service_role','private.billing_test_simulated_receipt(uuid)','execute')
  then raise exception 'Unexpected claim guard or grants'; end if;
end;
$proof$;
