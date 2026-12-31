-- Bootstrap only a disposable schema restore. Production and hosted TEST
-- already own their program identities. Never set their payment mode here.
DO $local$
BEGIN
  IF current_database() !~ '^rva_gate_[0-9]+_[0-9]+$' THEN
    RAISE EXCEPTION 'Disposable local database required';
  END IF;
  INSERT INTO public.program_catalog(program_code,name,program_type,default_commitment_months)
    VALUES ('total-wellness-12','TEST 12-Month Intensive','coaching',12);
  UPDATE private.payment_configuration SET provider_mode='sandbox' WHERE singleton;
END;
$local$;
