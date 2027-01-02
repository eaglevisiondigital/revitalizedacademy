-- Keep the original processor ledger and signed activation immutable. Use
-- the finance projection for both readers, including past adjustments.
begin;

create function private.enrollment_payment_summary(a public.journey_enrollment_activations)
returns jsonb language plpgsql stable strict security definer set search_path='' as $$
declare
  snapshot jsonb;
  credited bigint;
  square bigint;
  reductions bigint;
  on_account boolean;
begin
  -- Apply signing and finance first when deploying the full feature.
  -- Only the baseline schema has no additional credits to report.
  -- Never treat an incomplete installation as an empty ledger.
  if to_regclass('private.enrollment_finance_actions') is null
     and to_regclass('private.intensive_terminal_receipts') is null
     and to_regprocedure('private.enrollment_finance_projection(public.journey_enrollment_activations)') is null
     and not exists (select from pg_catalog.pg_attribute
       where attrelid='public.journey_enrollment_activations'::regclass
         and attname='signing_credit_cents' and not attisdropped) then
    return '{}'::jsonb;
  end if;

  select coalesce(sum(delta_cents) filter (where action='receipt' and
           (payload->>'method'='square' or lower(btrim(payload->>'provider'))='square')),0),
         coalesce(sum(least(delta_cents,0)),0),
         coalesce(bool_or(action in ('receipt','credit','terms','plan')),false)
    into square,reductions,on_account
    from private.enrollment_finance_actions where activation_id=a.id and contact_id=a.contact_id;
  if not on_account and a.signing_credit_cents=0 then return '{}'::jsonb; end if;

  snapshot:=private.enrollment_finance_projection(a);
  credited:=(snapshot->>'credited_cents')::bigint;
  -- The dedicated terminal form records a source, without a method selector.
  select square+coalesce(sum(obligation_cents),0) into square
    from private.intensive_terminal_receipts
    where activation_id=a.id and lower(btrim(provider))='square';
  -- A credit reversal carries no method. Attribute only the amount we can
  -- still substantiate even if every reversal was against a Square receipt.
  square:=least(greatest(square+reductions,0),greatest(credited,0));

  return jsonb_build_object(
    'payment_status',coalesce(snapshot->>'signing_payment_state','pending'),
    'payment_satisfied',(snapshot->>'payment_satisfied')::boolean,
    'net_paid_cents',credited,
    'payment_summary',jsonb_build_object(
      'currency',snapshot->>'currency','credited_cents',credited,'balance_cents',snapshot->'balance_cents',
      'total_cents',snapshot->'total_cents','square_cents',square,'staff_managed',on_account,
      'schedule',coalesce((select jsonb_agg(jsonb_build_object(
        'due_on',row->>'due_on','amount_cents',(row->>'amount_cents')::bigint) order by ord)
        from jsonb_array_elements(snapshot->'schedule') with ordinality i(row,ord)),'[]'::jsonb)
    ));
end $$;
revoke all on function private.enrollment_payment_summary(public.journey_enrollment_activations)
  from public,anon,authenticated,service_role;

alter function private.client_onboarding_context() rename to onboarding_before_payment_summary;
revoke all on function private.onboarding_before_payment_summary() from public,anon,authenticated,service_role;
create function private.client_onboarding_context()
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare result jsonb; rows jsonb;
begin
  result:=private.onboarding_before_payment_summary();
  -- Annotate only rows already returned by the verified account reader.
  select coalesce(jsonb_agg(item||coalesce(private.enrollment_payment_summary(a),'{}') order by pos),'[]')
    into rows from jsonb_array_elements(result->'enrollments') with ordinality x(item,pos)
    left join public.journey_enrollment_activations a on a.id::text=item->>'activation_id'
      and exists(select from public.client_access ca where ca.contact_id=a.contact_id and ca.user_id=auth.uid()
                 and not ca.needs_onboarding_claim and ca.status not in ('inactive','suspended'));
  return result||jsonb_build_object('enrollments',rows);
end $$;
revoke all on function private.client_onboarding_context() from public,anon,authenticated,service_role;
grant execute on function private.client_onboarding_context() to authenticated;

alter function private.production_client_enrollment_state(uuid) rename to state_before_payment_summary;
revoke all on function private.state_before_payment_summary(uuid) from public,anon,authenticated,service_role;
create function private.production_client_enrollment_state(p_contact_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb; payment jsonb;
begin
  result:=private.state_before_payment_summary(p_contact_id);
  select private.enrollment_payment_summary(a) into payment
    from public.journey_enrollment_activations a
    where a.id=(result->>'activation_id')::uuid and a.contact_id=p_contact_id;
  return result||coalesce(payment,'{}');
end $$;
revoke all on function private.production_client_enrollment_state(uuid) from public,anon,authenticated,service_role;
grant execute on function private.production_client_enrollment_state(uuid) to authenticated;
commit;
