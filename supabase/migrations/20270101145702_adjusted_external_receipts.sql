-- An adjusted enrollment has one effective schedule in the finance journal.
-- The initial external receipt form only knows the original schedule. Its
-- existing contact and enrollment locks serialize this check with changes.
-- Keep successful retries ahead of the check so a lost reply is recoverable.
do $patch$
declare
  body text:=pg_get_functiondef('private.record_external_enrollment_receipt(uuid,uuid,integer,uuid)'::regprocedure);
  insert_point text:='paid:=private.external_enrollment_paid(d)+p_received_cents;';
begin
  if array_length(string_to_array(body,insert_point),1)<>2 then
    raise exception 'Review the original installment receipt function before upgrading'; end if;
  execute replace(body,insert_point,$guard$
  IF EXISTS (SELECT FROM private.enrollment_finance_actions WHERE activation_id=a.id
    AND action IN ('receipt','credit','terms','plan')) THEN
    RAISE EXCEPTION 'Use Enrollment adjustments to review the updated balance and record additional payments.'
      USING ERRCODE='40001';
  END IF;
  $guard$||insert_point);
end $patch$;
