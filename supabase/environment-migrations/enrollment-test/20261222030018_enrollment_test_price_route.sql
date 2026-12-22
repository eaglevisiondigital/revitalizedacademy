-- Environment-only. Apply exclusively via the isolated enrollment TEST project.
-- No change to historical activations, provider routing, pricing or agreements.
do $preflight$
begin
  if not exists (select from supabase_migrations.schema_migrations
                 where name = 'test_pr333_ci_new_rva333_test_evidence_only')
     or not exists (select from supabase_migrations.schema_migrations
                    where name = 'preview_cad_initial_enrollment_prepayment')
     or not exists (select from private.payment_configuration
                    where singleton and enabled and provider_mode = 'sandbox')
     or exists (select from private.payment_requests where provider_mode is distinct from 'sandbox')
     or not exists (select from public.program_plan_prices p
                    join public.payment_merchant_routes r on r.route_key = p.merchant_route
                    where p.plan_code = 'holistic_foundations_3_month' and p.market_code = 'CA'
                      and p.currency = 'CAD' and p.checkout_state = 'sandbox_ready'
                      and p.active and r.market_code = p.market_code and r.currency = p.currency
                      and p.merchant_route <> 'CA_NMI') then
    raise exception 'Isolated enrollment TEST catalog required';
  end if;
end
$preflight$;

-- The owner writer already selects the referenced price's route. Direct
-- fixtures and later route overwrites must preserve the same invariant.
-- The private request writer still selects the payment route independently.
create function private.enrollment_test_price_route()
returns trigger
language plpgsql security definer set search_path = ''
as $guard$
declare
  catalog_key text;
begin
  if not exists (select from private.payment_configuration
                 where singleton and provider_mode = 'sandbox') then
    raise exception 'Enrollment TEST required' using errcode = '42501';
  end if;

  select p.merchant_route into catalog_key
  from public.program_plan_prices p
  join public.payment_merchant_routes r on r.route_key = p.merchant_route
    and r.market_code = p.market_code and r.currency = p.currency
  where p.id = new.plan_price_id and p.plan_code = new.plan_code
    and p.market_code = new.market_code and p.currency = new.currency
    and p.amount_cents = new.amount_cents and p.checkout_state = 'sandbox_ready';

  if catalog_key is null or catalog_key = 'CA_NMI'
     or (new.merchant_route is not null and new.merchant_route not in (catalog_key, 'CA_NMI')) then
    raise exception 'Enrollment price and catalog route disagree' using errcode = '22023';
  end if;
  new.merchant_route := catalog_key;
  return new;
end
$guard$;

revoke all on function private.enrollment_test_price_route() from public, anon, authenticated;
create trigger enrollment_test_price_route
before insert or update of merchant_route, plan_price_id on public.journey_enrollment_activations
for each row
when (new.plan_price_id is not null and new.plan_code = 'holistic_foundations_3_month'
      and new.market_code = 'CA' and new.currency = 'CAD')
execute function private.enrollment_test_price_route();
