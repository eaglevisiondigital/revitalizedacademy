-- Run only against TEST ferlxtisjxdvkjkgkqiy. This is a synthetic fixture, not
-- the staff_manage_programs schema migration. The #459 walk opens and cancels
-- the dialog. It neither installs a save RPC nor modifies any catalog offers.
DO $editor$
DECLARE
  seat constant uuid := '68141214-0000-4000-8000-000000000001';
  why constant text := 'TEST #459. DT authorized SQL fixture for the synthetic owner to inspect and cancel the program editor. No role default changed.';
  override_row public.staff_permission_overrides%ROWTYPE;
  project_url text := nullif(current_setting('app.settings.supabase_url',true),'');
BEGIN
  IF (project_url IS NOT NULL AND rtrim(project_url,'/') <> 'https://ferlxtisjxdvkjkgkqiy.supabase.co')
    OR NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations
                   WHERE version='20261228100717' AND name='test_elle_coach_calendar_hold')
    OR NOT EXISTS (SELECT FROM supabase_migrations.schema_migrations
                   WHERE version='20261228094133' AND name='test_elle_coach_schedule')
  THEN RAISE EXCEPTION 'TEST project markers are missing or do not match'; END IF;

  PERFORM 1 FROM auth.users u JOIN public.staff_access s ON s.user_id=u.id
    WHERE u.id=seat AND u.email='test-justyn-owner-795b3a827c3c2a6b8e@example.invalid'
      AND u.email_confirmed_at IS NOT NULL AND u.deleted_at IS NULL
      AND (u.banned_until IS NULL OR u.banned_until<=now())
      AND s.role='owner' AND s.status='active' AND s.onboarding_status IN ('complete','waived')
    FOR SHARE OF s;
  IF NOT FOUND THEN RAISE EXCEPTION 'Expected active TEST owner unavailable'; END IF;

  IF EXISTS (SELECT FROM public.staff_role_permission_defaults
             WHERE permission_key='programs.manage' AND allowed)
    OR EXISTS (SELECT FROM public.staff_permission_overrides
               WHERE permission_key='programs.manage' AND user_id<>seat AND allowed)
  THEN RAISE EXCEPTION 'Unexpected editor grant outside the TEST seat'; END IF;

  -- Same permission definition as 20261212192159. Deliberately omit its role
  -- defaults, grants and unrelated functions. A missing role grant is false.
  INSERT INTO public.staff_permission_catalog
    (permission_key, label, category, description, sensitive, sort_order)
  VALUES ('programs.manage','Manage Programs','Programs',
          'Edit program names, descriptions, inclusions, catalog prices, billing options, duration, type and status.',true,125)
  ON CONFLICT (permission_key) DO NOTHING;

  IF NOT EXISTS (SELECT FROM public.staff_permission_catalog
                 WHERE permission_key='programs.manage' AND active AND sensitive)
  THEN RAISE EXCEPTION 'Editor permission inactive or changed'; END IF;

  INSERT INTO public.staff_permission_overrides(user_id,permission_key,allowed,reason,updated_by)
    VALUES (seat,'programs.manage',true,why,seat)
    ON CONFLICT (user_id,permission_key) DO NOTHING RETURNING * INTO override_row;
  IF FOUND THEN
    INSERT INTO public.staff_access_audit(staff_user_id,action,actor_user_id,previous_value,new_value,reason)
      VALUES (seat,'staff_permission_changed',seat,'{}'::jsonb,to_jsonb(override_row),why);
  END IF;

  IF private.staff_has_permission(seat,'programs.manage') IS NOT TRUE
    OR NOT EXISTS (SELECT FROM public.staff_permission_overrides
                   WHERE user_id=seat AND permission_key='programs.manage' AND allowed)
  THEN RAISE EXCEPTION 'Permission unavailable or explicitly denied. No denial overridden'; END IF;
END
$editor$;

SELECT now() AS checked_at,
       private.staff_has_permission('68141214-0000-4000-8000-000000000001','programs.manage') AS can_manage,
       (SELECT count(*) FROM public.staff_permission_overrides
          WHERE permission_key='programs.manage' AND allowed) AS granted_seats,
       (SELECT count(*) FROM public.staff_role_permission_defaults
          WHERE permission_key='programs.manage' AND allowed) AS granting_roles,
       (SELECT count(*) FROM public.staff_access_audit
          WHERE staff_user_id='68141214-0000-4000-8000-000000000001'
            AND action='staff_permission_changed' AND reason LIKE 'TEST #459. DT authorized SQL fixture%'
            AND new_value->>'permission_key'='programs.manage') AS fixture_audits;
