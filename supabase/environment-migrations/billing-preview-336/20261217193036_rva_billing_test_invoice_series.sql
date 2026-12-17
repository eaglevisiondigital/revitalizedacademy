-- Non-default billing TEST branch only. A series generates independent CAD
-- drafts for staff review. No card, subscription, email or access side effects.
begin;
do $guard$
begin
  if not exists (select from public.app_runtime_config where config_key='deployment_environment'
      and active and config_value->>'environment'='staging' and config_value->>'payment_mode'='synthetic')
     or not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
     or not exists (select from pg_constraint where conname='preview_attempt_mode'
       and conrelid='private.nmi_payment_attempts'::regclass and convalidated)
     or to_regprocedure('public.my_transaction_invoices()') is null
  then raise exception 'Isolated billing TEST review with transaction invoices required'; end if;
end;
$guard$;

create table private.payment_invoice_series (
  id uuid primary key default gen_random_uuid(),
  contact_id uuid not null references public.contacts(id),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  nonce uuid not null,
  interval_months integer not null check (interval_months in (1,3,6,12)),
  first_due_date date not null check (first_due_date between date '0001-01-01' and date '9998-12-31'),
  line_items jsonb not null,
  client_note text check (length(client_note)<=1000),
  stopped_at timestamptz,
  stopped_by uuid references auth.users(id),
  check ((stopped_at is null)=(stopped_by is null)),
  unique (created_by, nonce),
  unique (id, contact_id)
);
alter table private.payment_invoice_series enable row level security;
revoke all on private.payment_invoice_series from public,anon,authenticated,service_role;
create index payment_invoice_series_contact on private.payment_invoice_series(contact_id);

alter table private.payment_invoices
  add column series_id uuid,
  add column series_cycle integer,
  add foreign key (series_id,contact_id) references private.payment_invoice_series(id,contact_id),
  add constraint invoice_series_origin check (
    (series_id is null and series_cycle is null) or
    (series_id is not null and series_cycle is not null and series_cycle>0 and due_date is not null
      and currency='CAD' and country='CA' and not one_off and subscription_payment_id is null)
  );
create unique index invoice_series_cycle on private.payment_invoices(series_id,series_cycle)
  where series_id is not null;

-- Extend the existing scoped staff projection only. The first due date remains
-- the anchor even if a short month clamps a particular cycle to its last day.
alter function private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
  rename to pre_series_invoice_snapshot;
create function private.rva_billing_invoice_snapshot(v private.payment_invoices,r private.payment_requests)
returns jsonb language plpgsql stable set search_path='' set timezone='UTC' as $$
declare
  result jsonb := private.pre_series_invoice_snapshot(v,r);
  series private.payment_invoice_series;
  latest boolean;
  next_due date;
begin
  if v.series_id is null then return result; end if;
  select * into strict series from private.payment_invoice_series
    where id=v.series_id and contact_id=v.contact_id;
  latest := not exists (select from private.payment_invoices i
    where i.series_id=v.series_id and i.series_cycle>v.series_cycle);
  if latest and series.stopped_at is null then
    next_due := (series.first_due_date + make_interval(months=>series.interval_months*v.series_cycle))::date;
  end if;
  return result || jsonb_build_object(
    'can_edit',false,
    'series',jsonb_build_object(
      'id',series.id,'cycle',v.series_cycle,'interval_months',series.interval_months,
      'active',series.stopped_at is null,'latest',latest,'next_due_date',next_due,
      'can_generate',next_due is not null and v.due_date<=current_date
    ));
end;
$$;
revoke all on function private.rva_billing_invoice_snapshot(private.payment_invoices,private.payment_requests)
  from public,anon,authenticated,service_role;

-- Authenticated staff identities are verified by the preview function. Browser
-- roles cannot call this command with a self-selected staff actor.
create function private.test_invoice_series_command(p_action text,p_data jsonb)
returns jsonb language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  actor uuid := (p_data->>'actor_id')::uuid;
  contact uuid := (p_data->>'contact_id')::uuid;
  request_nonce uuid := (p_data->>'nonce')::uuid;
  months integer := (p_data->>'interval_months')::integer;
  anchor date := (p_data->>'due_date')::date;
  note text := nullif(trim(p_data->>'note'),'');
  series private.payment_invoice_series;
  prior private.payment_invoices;
  draft private.payment_invoices;
  request private.payment_requests;
  cycle_no integer;
  invoice_due date;
  created jsonb;
begin
  if not exists (select from private.payment_configuration where singleton and enabled and provider_mode='sandbox')
     or p_data->>'provider_mode' is distinct from 'sandbox' then raise exception 'payments_unavailable'; end if;
  if not exists (select from public.staff_access where user_id=actor and status='active'
        and (role<>'coach' or onboarding_status='complete') and private.staff_has_permission(actor,'finance.manage'))
    then raise exception 'invoice_not_available' using errcode='42501'; end if;

  if p_action='create' then
    if contact is null or private.staff_action_allowed(actor,'finance.manage',contact) is not true
      then raise exception 'invoice_not_available' using errcode='42501'; end if;
    if request_nonce is null or months is null or months not in (1,3,6,12)
        or anchor is null or anchor not between date '0001-01-01' and date '9998-12-31'
        or length(note)>1000 then raise exception 'invalid_invoice'; end if;
    perform private.rva_billing_invoice_lines(p_data->'line_items');
    insert into private.payment_invoice_series(contact_id,created_by,nonce,interval_months,first_due_date,line_items,client_note)
      values(contact,actor,request_nonce,months,anchor,p_data->'line_items',note)
      on conflict (created_by,nonce) do nothing;
    select * into strict series from private.payment_invoice_series
      where created_by=actor and nonce=request_nonce for update;
    if (series.contact_id,series.interval_months,series.first_due_date,series.line_items,series.client_note)
        is distinct from (contact,months,anchor,p_data->'line_items',note) then raise exception 'invalid_invoice'; end if;
    cycle_no := 1;
  elsif p_action in ('generate','stop') then
    -- A request identifies the preceding invoice, never an arbitrary cycle
    -- or supplied amount. Concurrent clicks serialize on the parent row.
    select * into prior from private.payment_invoices
      where id=(p_data->>'invoice_id')::uuid and series_id is not null
        and private.staff_action_allowed(actor,'finance.manage',contact_id);
    if not found then raise exception 'invoice_not_available' using errcode='42501'; end if;
    select * into strict series from private.payment_invoice_series
      where id=prior.series_id and contact_id=prior.contact_id for update;
    if p_action='stop' then
      if series.stopped_at is null then
        update private.payment_invoice_series set stopped_at=now(),stopped_by=actor where id=series.id;
      end if;
      return jsonb_build_object('id',series.id,'active',false);
    end if;
    cycle_no := prior.series_cycle+1;
  else
    raise exception 'invalid_invoice';
  end if;

  select * into draft from private.payment_invoices where series_id=series.id and series_cycle=cycle_no;
  if not found then
    if series.stopped_at is not null or prior.due_date>current_date then raise exception 'invoice_locked'; end if;
    invoice_due := (series.first_due_date + make_interval(months=>series.interval_months*(cycle_no-1)))::date;
    -- The existing command rechecks staff scope, market and line items. Failure
    -- rolls back the entire operation, including a newly inserted series.
    created := public.payment_invoice_command('create',jsonb_build_object(
      'actor_id',actor,'contact_id',series.contact_id,'nonce',gen_random_uuid(),
      'due_date',invoice_due,'line_items',series.line_items,'note',series.client_note));
    update private.payment_invoices set series_id=series.id,series_cycle=cycle_no
      where id=(created->>'id')::uuid and contact_id=series.contact_id and series_id is null
      returning * into strict draft;
  end if;
  select * into request from private.payment_requests where id=draft.payment_request_id;
  return private.rva_billing_invoice_snapshot(draft,request);
end;
$$;

create function public.test_invoice_series_command(p_action text,p_data jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select private.test_invoice_series_command(p_action,p_data);
$$;
revoke all on function public.test_invoice_series_command(text,jsonb),private.test_invoice_series_command(text,jsonb)
  from public,anon,authenticated,service_role;
grant execute on function public.test_invoice_series_command(text,jsonb),private.test_invoice_series_command(text,jsonb)
  to service_role;
notify pgrst,'reload schema';
commit;
