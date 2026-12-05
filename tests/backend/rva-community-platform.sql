-- Disposable local PostgreSQL fixture for the Community preview migration.
-- Only these synthetic identities model the relevant platform and RVA contracts.
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;

CREATE SCHEMA auth;
CREATE SCHEMA private;
CREATE TABLE auth.users (id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT USAGE ON SCHEMA private TO authenticated;

CREATE TABLE public.contacts (
  id uuid PRIMARY KEY,
  first_name text,
  last_name text
);
CREATE TABLE public.households (
  id uuid PRIMARY KEY,
  status text NOT NULL DEFAULT 'active',
  household_type text NOT NULL DEFAULT 'family'
);
CREATE TABLE public.household_members (
  household_id uuid NOT NULL REFERENCES public.households(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  status text NOT NULL DEFAULT 'active',
  PRIMARY KEY (household_id, contact_id)
);
CREATE TABLE public.journey_enrollment_activations (
  id uuid PRIMARY KEY,
  access_status text NOT NULL DEFAULT 'active',
  test_gates_complete boolean NOT NULL DEFAULT true
);
CREATE TABLE public.client_memberships (
  id uuid PRIMARY KEY,
  activation_id uuid NOT NULL REFERENCES public.journey_enrollment_activations(id),
  status text NOT NULL DEFAULT 'active'
);
CREATE TABLE public.client_access (
  contact_id uuid PRIMARY KEY REFERENCES public.contacts(id),
  user_id uuid UNIQUE REFERENCES auth.users(id),
  membership_id uuid NOT NULL REFERENCES public.client_memberships(id),
  household_id uuid REFERENCES public.households(id),
  status text NOT NULL DEFAULT 'active',
  needs_onboarding_claim boolean NOT NULL DEFAULT false
);
CREATE TABLE public.staff_access (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id),
  role text NOT NULL,
  status text NOT NULL DEFAULT 'active',
  onboarding_status text NOT NULL DEFAULT 'complete',
  display_name text NOT NULL
);
CREATE TABLE public.client_coach_assignments (
  coach_user_id uuid NOT NULL REFERENCES auth.users(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  membership_id uuid REFERENCES public.client_memberships(id),
  status text NOT NULL DEFAULT 'active',
  ended_at timestamptz,
  PRIMARY KEY (coach_user_id, contact_id)
);
CREATE TABLE private.test_staff_permissions (
  user_id uuid NOT NULL REFERENCES auth.users(id),
  permission text NOT NULL,
  PRIMARY KEY (user_id, permission)
);
CREATE TABLE private.test_staff_contact_scope (
  user_id uuid NOT NULL REFERENCES auth.users(id),
  contact_id uuid NOT NULL REFERENCES public.contacts(id),
  PRIMARY KEY (user_id, contact_id)
);

CREATE FUNCTION private.enrollment_gates_complete(p_activation public.journey_enrollment_activations)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT p_activation.test_gates_complete;
$$;
CREATE FUNCTION private.staff_has_permission(p_user_id uuid, p_permission text)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT FROM private.test_staff_permissions
    WHERE user_id = p_user_id AND permission = p_permission
  );
$$;
CREATE FUNCTION private.staff_can_access_contact(p_user_id uuid, p_contact_id uuid)
RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (
    SELECT FROM private.test_staff_contact_scope
    WHERE user_id = p_user_id AND contact_id = p_contact_id
  );
$$;

INSERT INTO auth.users (id) VALUES
  ('00000000-0000-0000-0000-000000000001'),
  ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'),
  ('00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000005'),
  ('00000000-0000-0000-0000-000000000006');
INSERT INTO public.staff_access (user_id, role, display_name) VALUES
  ('00000000-0000-0000-0000-000000000001', 'owner', 'Test Staff'),
  ('00000000-0000-0000-0000-000000000002', 'coach', 'Test Coach'),
  ('00000000-0000-0000-0000-000000000003', 'support', 'Test Health Advocate');
INSERT INTO private.test_staff_permissions (user_id, permission)
  SELECT user_id, 'messaging.manage' FROM public.staff_access;

INSERT INTO public.contacts (id, first_name, last_name) VALUES
  ('00000000-0000-0000-0000-000000000104', 'Client', 'Alpha'),
  ('00000000-0000-0000-0000-000000000105', 'Client', 'Beta'),
  ('00000000-0000-0000-0000-000000000106', 'Client', 'Gamma'),
  ('00000000-0000-0000-0000-000000000107', 'Dependent', 'Beta');
INSERT INTO public.households (id) VALUES
  ('00000000-0000-0000-0000-000000000201'),
  ('00000000-0000-0000-0000-000000000202');
INSERT INTO public.household_members (household_id, contact_id) VALUES
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000104'),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000105'),
  ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000106'),
  ('00000000-0000-0000-0000-000000000202', '00000000-0000-0000-0000-000000000107');
INSERT INTO public.journey_enrollment_activations (id) VALUES
  ('00000000-0000-0000-0000-000000000301'),
  ('00000000-0000-0000-0000-000000000302');
INSERT INTO public.client_memberships (id, activation_id) VALUES
  ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000301'),
  ('00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000302');
INSERT INTO public.client_access (contact_id, user_id, membership_id, household_id) VALUES
  ('00000000-0000-0000-0000-000000000104', '00000000-0000-0000-0000-000000000004',
   '00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000201'),
  ('00000000-0000-0000-0000-000000000105', '00000000-0000-0000-0000-000000000005',
   '00000000-0000-0000-0000-000000000402', '00000000-0000-0000-0000-000000000202'),
  ('00000000-0000-0000-0000-000000000106', '00000000-0000-0000-0000-000000000006',
   '00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000201');
INSERT INTO public.client_coach_assignments (coach_user_id, contact_id, membership_id) VALUES
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000104',
   '00000000-0000-0000-0000-000000000401');
INSERT INTO private.test_staff_contact_scope (user_id, contact_id) VALUES
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000104'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000105'),
  ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000106'),
  ('00000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000104'),
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000104');
