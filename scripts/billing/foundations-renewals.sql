-- Forward candidate for the recovered initial-prepayment scheduler only.
-- Requires the interval-aware request schema. Never rewrite a newer billing
-- implementation or adjust dates, amounts or credentials on existing rows.
BEGIN;
DO $renewals$
DECLARE
  outcome regprocedure:='private.nmi_enrollment_recurring_outcome()'::regprocedure;
  summary regprocedure:='private.payment_request_summary(uuid)'::regprocedure;
  src text;
  first_interval constant text:='CASE WHEN anchor_number=1 THEN request.initial_billing_months ELSE 1 END';
  restart_interval constant text:='CASE WHEN installment.number=1 THEN request.initial_billing_months ELSE 1 END';
  marker constant text:='|| CASE WHEN private.nmi_initial_prepayment_available(r)';
BEGIN
  PERFORM billing_interval_months FROM private.payment_requests LIMIT 0;
  IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=outcome AND prosecdef)
    IS DISTINCT FROM '5c4fa7cbb97b79ce2811210f1cc7958ba34f63de1b71675c4b1eb803cf9ea9c2'
  THEN RAISE EXCEPTION 'Reconcile installed renewal scheduler before applying this change'; END IF;
  src:=pg_get_functiondef(outcome);
  -- Always add calendar months to the UTC anchor. A historical prepaid
  -- election covers three initial months followed by monthly renewals.
  src:=replace(src,'months=>installment.number-anchor_number+',
    'months=>(installment.number-anchor_number)*request.billing_interval_months+');
  src:=replace(src,first_interval,
    'CASE WHEN anchor_number=1 AND request.initial_billing_months>1 THEN request.initial_billing_months ELSE request.billing_interval_months END');
  src:=replace(src,restart_interval,
    'CASE WHEN installment.number=1 AND request.initial_billing_months>1 THEN request.initial_billing_months ELSE request.billing_interval_months END');
  EXECUTE src;

  -- The checkout validates this period against the price and minimum. Keep
  -- the existing summary fields and the historical prepayment choices.
  SELECT pg_get_functiondef(oid) INTO STRICT src FROM pg_proc WHERE oid=summary AND prosecdef;
  IF strpos(src,'''billing_interval_months'',r.billing_interval_months')=0 THEN
    IF (SELECT encode(sha256(convert_to(prosrc,'UTF8')),'hex') FROM pg_proc WHERE oid=summary)
      NOT IN ('ab83b35d8df6b4bcefaca86c31f37ef4ccd34275f7e8bfd4bf665bc8984b12cd',
              '2c44133a28e81015a332afba64f3f4bced5afa81aa6a894c26609e87851ccb03')
    THEN RAISE EXCEPTION 'Reconcile installed enrollment summary before applying this change'; END IF;
    EXECUTE replace(src,marker,
      '|| jsonb_build_object(''billing_interval_months'',r.billing_interval_months) '||marker);
  END IF;
END
$renewals$;
COMMIT;
