BEGIN;

-- The isolated preview's synthetic receipt RPC predates the manual method
-- allowlist. Keep past receipts available for review and reversal.
CREATE FUNCTION private.check_preview_receipt_method()
RETURNS trigger LANGUAGE plpgsql SET search_path = '' AS $$
BEGIN
  IF NEW.payment_method NOT IN (
    'external_card','ach_bank_transfer','wire_transfer','cash','check','complimentary_waived','other'
  ) THEN
    RAISE EXCEPTION 'Unsupported payment method';
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.check_preview_receipt_method() FROM PUBLIC, anon, authenticated, service_role;

CREATE TRIGGER check_preview_receipt_method
  BEFORE INSERT OR UPDATE OF payment_method ON public.payment_records
  FOR EACH ROW WHEN (NEW.provider = 'manual_staff')
  EXECUTE FUNCTION private.check_preview_receipt_method();

COMMIT;
