-- Disposable HHL fixture only. Same household, three distinct signed-in users.
-- User 2 is a child, 12 is their recorded guardian and 13 is another adult.
RESET ROLE;
ALTER TABLE public.client_access ADD COLUMN user_id uuid UNIQUE,
  ADD COLUMN household_id uuid, ADD COLUMN needs_onboarding_claim boolean NOT NULL DEFAULT false;
CREATE TABLE public.households (id uuid PRIMARY KEY, primary_contact_id uuid, status text);
CREATE TABLE public.household_members (
  household_id uuid REFERENCES public.households(id), contact_id uuid UNIQUE NOT NULL,
  relationship_type text, status text, date_of_birth date, guardian_contact_id uuid
);
INSERT INTO auth.users(id) VALUES ('10000000-0000-4000-8000-000000000012'),('10000000-0000-4000-8000-000000000013');
CREATE OR REPLACE FUNCTION private.full_member_access() RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT auth.uid() IN ('10000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000012',
                       '10000000-0000-4000-8000-000000000013')
$$;
DO $test$
DECLARE
  child_user uuid := '10000000-0000-4000-8000-000000000002';
  parent_user uuid := '10000000-0000-4000-8000-000000000012';
  other_user uuid := '10000000-0000-4000-8000-000000000013';
  kid uuid := '10000000-0000-4000-8000-000000000102';
  guardian uuid := '10000000-0000-4000-8000-000000000112';
  other_adult uuid := '10000000-0000-4000-8000-000000000113';
  home uuid := '10000000-0000-4000-8000-000000000201';
  different_home uuid := '10000000-0000-4000-8000-000000000202';
  today date := (now() AT TIME ZONE 'America/New_York')::date;
BEGIN
  INSERT INTO public.households VALUES (home,guardian,'active'),(different_home,other_adult,'active');
  INSERT INTO public.household_members VALUES
    (home,kid,'child','active',today - interval '8 years',guardian),
    (home,guardian,'self','active',today - interval '35 years',NULL),
    (home,other_adult,'wife','active',today - interval '36 years',NULL);
  INSERT INTO public.client_access(user_id,contact_id,household_id,status) VALUES
    (child_user,kid,home,'active'),(parent_user,guardian,home,'active'),(other_user,other_adult,home,'active');

  IF EXISTS (SELECT FROM unnest(ARRAY['anon','authenticated','service_role']) AS roles(name)
    WHERE has_function_privilege(name,'private.hhl_kids_eligible(date)','EXECUTE')) THEN
    RAISE EXCEPTION 'Audience helper is directly executable';
  END IF;
  PERFORM set_config('app.actor',other_user::text,false);
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Unrelated household adult admitted'; END IF;
  PERFORM set_config('app.actor',parent_user::text,false);
  IF private.hhl_kids_eligible(today+30) IS NOT TRUE THEN RAISE EXCEPTION 'Guardian denied'; END IF;
  UPDATE public.household_members SET guardian_contact_id=NULL WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Household owner admitted without a guardian link'; END IF;
  UPDATE public.household_members SET guardian_contact_id=guardian, household_id=different_home WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Cross-household guardian admitted'; END IF;
  UPDATE public.household_members SET household_id=home, status='inactive' WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Guardian of inactive child admitted'; END IF;
  UPDATE public.household_members SET status='active', date_of_birth=NULL WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Missing birth date admitted'; END IF;
  UPDATE public.household_members SET date_of_birth=today+1 WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today+7) THEN RAISE EXCEPTION 'Future birth date admitted'; END IF;
  UPDATE public.household_members SET date_of_birth=today - interval '12 years' WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Guardian admitted on twelfth birthday'; END IF;
  PERFORM set_config('app.actor',child_user::text,false);
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Twelve-year-old admitted'; END IF;
  UPDATE public.household_members SET date_of_birth=today - interval '12 years' + interval '1 day' WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today) IS NOT TRUE OR private.hhl_kids_eligible(today+1) THEN
    RAISE EXCEPTION 'Age boundary ignored for a future occurrence';
  END IF;
  UPDATE public.household_members SET date_of_birth=today - interval '8 years',relationship_type='dependent' WHERE contact_id=kid;
  IF private.hhl_kids_eligible(today+55) IS NOT TRUE THEN RAISE EXCEPTION 'Eligible dependent denied'; END IF;
  UPDATE public.household_members SET relationship_type='child' WHERE contact_id=kid;
  UPDATE public.households SET status='inactive' WHERE id=home;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Inactive household admitted'; END IF;
  UPDATE public.households SET status='active' WHERE id=home;
  UPDATE public.client_access SET needs_onboarding_claim=true WHERE user_id=child_user;
  IF private.hhl_kids_eligible(today) THEN RAISE EXCEPTION 'Unclaimed account admitted'; END IF;
  UPDATE public.client_access SET needs_onboarding_claim=false WHERE user_id=child_user;
  IF private.hhl_kids_eligible(today) IS NOT TRUE THEN RAISE EXCEPTION 'Child denied'; END IF;
END $test$;
