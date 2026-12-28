-- Run inside the caller's disposable test transaction. Two active members
-- share a household. The third and fourth are unrelated.
DO $$
DECLARE
  actor uuid;
  subject uuid;
  household uuid;
  membership uuid;
BEGIN
  IF current_database() !~ '^rva_gate_[0-9]+_[0-9]+$' THEN
    RAISE EXCEPTION 'Disposable database required';
  END IF;
  FOR i IN 1..4 LOOP
    actor := ('68141223-0000-4000-8000-00000000000' || i)::uuid;
    INSERT INTO auth.users(id,email,email_confirmed_at)
      VALUES (actor,'cycle-' || i || '@example.invalid',now());
    SELECT contact_id INTO subject FROM public.profiles WHERE user_id = actor;
    IF i <> 2 THEN
      INSERT INTO public.households(primary_contact_id, household_type, status)
        VALUES (subject, CASE WHEN i = 1 THEN 'couple' ELSE 'individual' END, 'active')
        RETURNING id INTO household;
    END IF;
    INSERT INTO public.household_members(household_id, contact_id, relationship_type, sex, is_primary)
      VALUES (household, subject, CASE i WHEN 1 THEN 'wife' WHEN 2 THEN 'husband' ELSE 'self' END,
        CASE WHEN i = 2 THEN 'male' WHEN i <> 4 THEN 'female' END, i <> 2);
    INSERT INTO public.client_memberships(primary_contact_id, household_id, program_code, status)
      VALUES (subject,household,'holistic-foundations','active') RETURNING id INTO membership;
    INSERT INTO public.client_access(membership_id, household_id, contact_id, user_id, status, needs_onboarding_claim)
      VALUES (membership, household, subject, actor, 'active', false);
  END LOOP;
END;
$$;

-- Isolate the payment dependency without touching provider or ledger records.
CREATE OR REPLACE FUNCTION private.full_member_access() RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
    SELECT auth.uid() BETWEEN '68141223-0000-4000-8000-000000000001'::uuid
      AND '68141223-0000-4000-8000-000000000004'::uuid
      AND current_setting('cycle.test_paid', true) IS DISTINCT FROM 'false';
  $$;
