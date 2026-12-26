-- Private, synthetic CAD reporting facts only. The enclosing installation
-- restricts the schema and the reporting entry point to the TEST boundary.
create table revenue26.members (
  contact int primary key,
  joined_at timestamptz not null
);

create table revenue26.subscriptions (
  subscription int primary key,
  contact int not null references revenue26.members,
  unique (subscription, contact)
);

create table revenue26.terms (
  subscription int not null references revenue26.subscriptions,
  starts_at timestamptz not null,
  months int not null check (months in (1,3,6,12)),
  ends_at timestamptz check (ends_at > starts_at),
  primary key (subscription, starts_at)
);

create table revenue26.invoices (
  invoice int primary key,
  contact int not null references revenue26.members,
  amount_cents int not null check (amount_cents > 0),
  issued_at timestamptz,
  cancelled_at timestamptz check (cancelled_at >= issued_at),
  unique (invoice, contact)
);

-- Posted amounts only. Credits are positive magnitudes against one original.
-- Invoice receipts and successful renewals are also the source of gross.
create table revenue26.postings (
  id int primary key,
  contact int not null references revenue26.members,
  posted_at timestamptz not null,
  kind text not null check (kind in ('sale','renewal','receipt','refund','void')),
  cents int not null check (cents > 0),
  invoice int,
  subscription int,
  cycle int check (cycle > 0),
  original int,
  unique (id, contact),
  unique (subscription, cycle),
  foreign key (subscription,contact) references revenue26.subscriptions(subscription,contact),
  foreign key (invoice,contact) references revenue26.invoices(invoice,contact),
  foreign key (original,contact) references revenue26.postings(id,contact),
  check ((kind='receipt') = (invoice is not null)),
  check ((kind='renewal') = (subscription is not null)),
  check ((kind='renewal') = (cycle is not null)),
  check ((kind in ('refund','void')) = (original is not null)),
  check (original <> id)
);
create index on revenue26.postings(posted_at);
create index on revenue26.postings(invoice, posted_at) where invoice is not null;

create table revenue26.declines (
  attempt int primary key,
  subscription int not null references revenue26.subscriptions,
  cycle int not null check (cycle > 0),
  failed_at timestamptz not null
);
create index on revenue26.declines(subscription,cycle,failed_at);

-- NULL scope is reserved for authorized founders. An empty scope always
-- returns zero. Contacts are resolved by the caller inside the database.
create or replace function revenue26.summary(p_period text,p_date date,p_contacts int[] default null)
returns jsonb language plpgsql stable security invoker
set search_path='' set timezone='UTC' as $$
declare
  lo timestamptz;
  hi timestamptz;
  result jsonb;
begin
  if p_period is null or p_period not in ('day','week','month') or
     p_date is null or p_date not between date '2020-01-01' and date '2099-12-31' then
    raise exception 'Invalid period' using errcode='22023';
  end if;
  lo := date_trunc(p_period, p_date::timestamp at time zone 'UTC');
  hi := lo + case p_period when 'day' then interval '1 day'
                          when 'week' then interval '7 days' else interval '1 month' end;

  with scope as (
    select contact, joined_at from revenue26.members
    where p_contacts is null or contact=any(p_contacts)
  ), movements as (
    select p.kind, p.cents,
      p.kind='renewal' and exists (
        select 1 from revenue26.declines d
        where d.subscription=p.subscription and d.cycle=p.cycle and d.failed_at<p.posted_at
      ) as recovered
    from revenue26.postings p join scope using(contact)
    where p.posted_at>=lo and p.posted_at<hi
  ), cash as (
    select coalesce(sum(cents) filter (where kind in ('sale','renewal','receipt')),0) as gross,
      coalesce(sum(cents) filter (where kind='refund'),0) as refunds,
      coalesce(sum(cents) filter (where kind='void'),0) as voids,
      count(*) filter (where kind='renewal') as renewed,
      coalesce(sum(cents) filter (where kind='renewal'),0) as renewal_total,
      count(*) filter (where recovered) as recovered,
      coalesce(sum(cents) filter (where recovered),0) as recovery_total
    from movements
  ), latest as (
    -- Choose the most recent effective term before applying end dates.
    -- An ended successor cannot reactivate an older superseded term.
    select distinct on (t.subscription) t.subscription,t.months,t.ends_at
    from revenue26.terms t join revenue26.subscriptions s using(subscription) join scope using(contact)
    where t.starts_at<hi
    order by t.subscription,t.starts_at desc
  ), plans as (
    select p.months,p.price_cents,count(l.subscription) as active
    from (values (1,9900),(3,26700),(6,47400),(12,82800)) p(months,price_cents)
    left join latest l on p.months=l.months and (l.ends_at is null or l.ends_at>=hi)
    group by p.months,p.price_cents
  ), balances as (
    -- A paid invoice is counted once, at full payment. A later refund does
    -- not create a new receivable. Exclude drafts and future cash flows.
    select i.invoice,i.issued_at,i.cancelled_at,i.amount_cents,
      coalesce(sum(p.cents) filter (where p.posted_at<lo),0) as paid_open,
      coalesce(sum(p.cents),0) as paid_close
    from revenue26.invoices i join scope using(contact)
    left join revenue26.postings p on p.invoice=i.invoice and p.contact=i.contact
      and p.posted_at>=i.issued_at and p.posted_at<hi
      and (i.cancelled_at is null or p.posted_at<i.cancelled_at)
      -- A void cancels the matching receipt in full from its posting
      -- time onward. The earlier report remains closed as originally paid.
      and not exists (select from revenue26.postings v
        where v.original=p.id and v.contact=p.contact and v.kind='void'
          and v.posted_at>=p.posted_at and v.posted_at<hi)
    where i.issued_at<hi
    group by i.invoice
  ), invoices as (
    select count(*) filter (where issued_at>=lo) as issued_count,
      coalesce(sum(amount_cents) filter (where issued_at>=lo),0) as issued_cents,
      count(*) filter (where paid_open<amount_cents and paid_close>=amount_cents) as paid_count,
      coalesce(sum(amount_cents) filter (where paid_open<amount_cents and paid_close>=amount_cents),0) as paid_cents,
      count(*) filter (where paid_close<amount_cents and (cancelled_at is null or cancelled_at>=hi)) as outstanding_count,
      coalesce(sum(amount_cents-paid_close) filter
        (where paid_close<amount_cents and (cancelled_at is null or cancelled_at>=hi)),0) as outstanding_cents
    from balances
  )
  select jsonb_build_object(
    'period',p_period,'start',to_char(lo,'YYYY-MM-DD'),'end',to_char(hi-interval '1 day','YYYY-MM-DD'),
    'currency','CAD','gross_cents',gross,'refund_cents',refunds,'void_cents',voids,'net_cents',gross-refunds-voids,
    'signups',(select count(*) from scope where joined_at>=lo and joined_at<hi),
    'plans',(select jsonb_agg(to_jsonb(p) order by p.months) from plans p),
    'renewal_count',renewed,'renewal_cents',renewal_total,
    'failed_count',(select count(*) from revenue26.declines d
      join revenue26.subscriptions s using(subscription) join scope using(contact)
      where d.failed_at>=lo and d.failed_at<hi),
    'recovered_count',recovered,'recovered_cents',recovery_total
  ) || to_jsonb(i) into result from cash cross join invoices i;
  return result;
end;
$$;
revoke all on function revenue26.summary(text,date,int[]) from public;
