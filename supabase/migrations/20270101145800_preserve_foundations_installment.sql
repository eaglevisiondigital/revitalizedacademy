-- The staff plan reader also pre-fills agreement and checkout fields. Only
-- an explicit change to the contract can replace its per-period amount. The
-- projection already carries total_cents and balance_cents separately.
do $patch$
declare
  body text:=pg_get_functiondef('private.state_before_payment_summary(uuid)'::regprocedure);
  prior text:=$before$'amount_cents',snapshot->'total_cents'$before$;
begin
  if array_length(string_to_array(body,prior),1)<>2 then
    raise exception 'Review the enrollment finance reader before upgrading'; end if;
  execute replace(body,prior,$after$'amount_cents',case
      when a.program_code='holistic-foundations' and a.amount_cents is not null and not exists(
        select from private.enrollment_finance_actions where activation_id=a.id and action='terms')
        then to_jsonb(a.amount_cents)
      else snapshot->'total_cents' end$after$);
end $patch$;
