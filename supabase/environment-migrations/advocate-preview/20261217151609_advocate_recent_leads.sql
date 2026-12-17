-- TEST managed Office v1. Show newly acquired leads first, even for advocates
-- with more than one page of contacts. Keep the existing UUID cursor contract.
begin;
create index affiliate_recent_leads on private.affiliate_lead_owners
  (affiliate_user_id, acquired_at desc, contact_id desc);

-- The managed RPC is not in the historical baseline. Pin the exact list
-- fragment so we cannot overwrite unrelated task, note or write changes.
do $migration$
declare
  definition text := pg_get_functiondef('public.affiliate_friday_operation(text,jsonb,text)'::regprocedure);
  previous text := $old$where o.affiliate_user_id=actor and (cursor_id is null or o.contact_id>cursor_id)
      order by o.contact_id limit page_limit+1$old$;
  replacement text := $new$where o.affiliate_user_id=actor and (cursor_id is null or
        (o.acquired_at,o.contact_id) < (
          select anchor.acquired_at,anchor.contact_id from private.affiliate_lead_owners anchor
          where anchor.affiliate_user_id=actor and anchor.contact_id=cursor_id
        ))
      order by o.acquired_at desc,o.contact_id desc limit page_limit+1$new$;
begin
  if array_length(string_to_array(definition,previous),1) is distinct from 2 then
    raise exception 'Review the current TEST Office list before changing its order';
  end if;
  execute replace(definition,previous,replacement);
end;
$migration$;
commit;
