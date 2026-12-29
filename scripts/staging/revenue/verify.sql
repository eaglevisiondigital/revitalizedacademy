-- Isolated TEST verification. Enclose in a transaction and roll back.
do $$
declare
  a revenue26.reviewers;
  s text; key text; r jsonb; p text;
  dep text:=repeat('b',24);
begin
  if exists(select 1 from revenue26.sessions) then raise exception 'Concurrent review'; end if;
  for a in select * from revenue26.reviewers order by subject loop
    key:=encode(sha256(convert_to(gen_random_uuid()::text,'UTF8')),'hex');
    r:=public.rva_revenue26('login',dep,key,a.subject);
    if a.seat is null and a.subject<>'26000000-0000-4000-8000-000000000003' then
      if r is not null then raise exception 'Unexpected reader'; end if;
      continue;
    end if;
    if r is distinct from '{"ok":true}'::jsonb then raise exception 'Sign-in failed'; end if;
    if public.rva_revenue26('report',repeat('a',24),key,null,'day','2026-12-26') is not null
      then raise exception 'Cross-deploy access'; end if;
    foreach p in array array['day','week','month'] loop
      r:=public.rva_revenue26('report',dep,key,null,p,'2026-12-26');
      if a.seat is null then
        if r->>'audience' is distinct from 'staff' or r ?| array['net_cents','plans','signups','gross_cents']
          or (r->>'failed_count')::int is distinct from (case p when 'day' then 1 when 'week' then 2 else 3 end)
          then raise exception 'Invalid staff scope'; end if;
      else
        if r->>'audience' is distinct from 'founder' or
          (r->>'net_cents')::int is distinct from (case p when 'day' then 199500 when 'week' then 357200 else 522000 end)
          then raise exception 'Invalid founder totals'; end if;
      end if;
    end loop;
    update revenue26.reviewers set active=false where subject=a.subject;
    if public.rva_revenue26('report',dep,key,null,'day','2026-12-26') is not null then raise exception 'Revoked session accepted'; end if;
    update revenue26.reviewers set active=true where subject=a.subject;
    perform public.rva_revenue26('logout',dep,key);
    if public.rva_revenue26('report',dep,key,null,'day','2026-12-26') is not null then raise exception 'Logged out session accepted'; end if;
  end loop;
  if exists(select 1 from revenue26.sessions) then raise exception 'Session cleanup failed'; end if;
  foreach s in array array['anon','authenticated','service_role'] loop
    if has_schema_privilege(s,'revenue26','usage')
      or exists(select 1 from pg_class where relnamespace='revenue26'::regnamespace and relkind='r'
        and (not relrowsecurity or has_table_privilege(s,oid,'select,insert,update,delete')))
      or has_function_privilege(s,'revenue26.summary(text,date,int[])','execute')
      or has_function_privilege(s,'public.rva_revenue26(text,text,text,uuid,text,date)','execute')<>(s='service_role')
      then raise exception 'Invalid privileges'; end if;
  end loop;
end $$;
-- An invoice payment can be voided the following day. The earlier day stays
-- paid, its balance reopens, then a replacement receipt closes it again.
-- These extra rows exist only inside this rollback test.
insert into revenue26.invoices values (1001,2,9900,'2030-01-01 01:00+00',null);
insert into revenue26.postings(id,contact,posted_at,kind,cents,invoice,original) values
  (1001,2,'2030-01-01 02:00+00','receipt',9900,1001,null),
  (1002,2,'2030-01-02 00:00+00','void',9900,null,1001),
  (1003,2,'2030-01-03 02:00+00','receipt',9900,1001,null);
do $$
declare r jsonb;
begin
  for n in 1..3 loop
    r:=revenue26.summary('day',make_date(2030,1,n),array[2]);
    if (r->>'paid_count')::int is distinct from (case n when 2 then 0 else 1 end)
       or (r->>'outstanding_cents')::int is distinct from (case n when 2 then 9900 else 0 end)
       or (r->>'net_cents')::int is distinct from (case n when 2 then -9900 else 9900 end)
    then raise exception 'Voided receipt at day %',n; end if;
  end loop;
end $$;
select now() as verified, 'passed' as access_and_aggregate_checks, (select count(*) from revenue26.sessions) as open_sessions;
