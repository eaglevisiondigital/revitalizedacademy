begin;

-- A reference on a gateway posting may be a transaction identifier. Enforce
-- redaction here even if a caller changes the portal's requested columns.
revoke select (reference_number) on public.payment_records from public, anon, authenticated;

create or replace function public.staff_enrollment_billing_summary(p_journey_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', a.id, 'program_code', a.program_code, 'program_name', a.program_name,
    'billing_choice', a.billing_choice, 'commitment_months', a.commitment_months, 'amount_cents', a.amount_cents,
    'currency', a.currency, 'payment_status', a.payment_status, 'agreement_status', a.agreement_status,
    'access_status', a.access_status, 'payment_url', a.payment_url, 'agreement_url', a.agreement_url)
  from public.journey_enrollment_activations a
  where a.journey_id = p_journey_id and private.can_manage_payment_contact(a.contact_id, true)
  order by a.created_at desc, a.id desc limit 1;
$$;

-- Confirm both the journey and the payment belong to the scoped contact.
-- A method label alone is insufficient evidence of a manual receipt.
create function public.staff_manual_receipt_references(p_journey_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(r.id, r.reference_number), '{}'::jsonb)
  from public.payment_records r
  join public.contact_journeys j on j.id=r.journey_id and j.contact_id=r.contact_id
  where r.journey_id=p_journey_id and private.can_manage_payment_contact(r.contact_id, true)
    and r.reference_number is not null and r.recorded_by is not null
    and r.transaction_type in ('payment','waiver')
    and r.payment_method in ('external_card','interac_etransfer','ach_bank_transfer',
      'wire_transfer','cash','check','complimentary_waived','other')
    and r.payment_request_id is null and r.installment_id is null and r.merchant_route is null
    and r.provider is null and r.provider_mode is null and r.provider_transaction_id is null
    and r.provider_status is null;
$$;
revoke all on function public.staff_manual_receipt_references(uuid) from public, anon, authenticated, service_role;
grant execute on function public.staff_manual_receipt_references(uuid) to authenticated;

commit;
