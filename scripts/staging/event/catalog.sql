-- TEST-only. Check the existing catalog before storage or sale. Never edit it.
do $$ begin
 if current_setting('event26.project_ref',true) is distinct from 'nqijwrtgnivvkocwqkmh'
    or not exists(select from recovery26.config where project_ref='nqijwrtgnivvkocwqkmh'
     and mode='sandbox' and merchant='1376550' and processor='ccprocessora' and currency='CAD')
    or exists(select from event26.orders) then raise exception 'wrong_review'; end if;
end $$;
create function event26.check_catalog() returns trigger language plpgsql set search_path='' as $$
declare o event26.orders; matched text;
begin
 select * into strict o from event26.orders where id=new.invoice_id;
 select b.plan_key into strict matched from public.billing_plans b
   where b.active and b.currency='CAD' and b.amount_cents=o.amount_cents
     and b.plan_key=case o.plan when '1' then 'rva_coaching_monthly' when '3' then 'rva_3_month'
       when '6' then 'rva_6_month' when '12' then 'rva_annual' end
     and b.interval_count=o.plan::int
     and b.billing_interval::text=case o.plan when '1' then 'monthly' else 'custom' end
   for share;
 return new;
end $$;
revoke all on function event26.check_catalog() from public,anon,authenticated,service_role;
create trigger event_plan_guard before insert on event26.actions for each row execute function event26.check_catalog();
