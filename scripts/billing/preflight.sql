BEGIN READ ONLY;
SELECT current_database(), current_user, current_setting('transaction_read_only') AS read_only;
SELECT count(*) AS total, count(*) FILTER (WHERE active) AS active FROM public.billing_plans;
SELECT plan_key, name, currency, amount_cents, billing_interval, interval_count, commitment_months, program_code
FROM public.billing_plans WHERE active ORDER BY plan_key;
SELECT to_regprocedure('public.staff_billing_subscription_list(uuid)') IS NOT NULL AS managed_list,
       has_function_privilege('service_role',
         to_regprocedure('public.nmi_billing_subscription_command(text,jsonb)'), 'EXECUTE') AS managed_command,
       has_function_privilege('service_role',
         to_regprocedure('private.nmi_billing_subscription_command(text,jsonb)'), 'EXECUTE') AS direct_command_enabled,
       has_function_privilege('authenticated', to_regprocedure(
         'public.create_membership_subscription(uuid,uuid,text,text,text,text,timestamptz,timestamptz)'
       ), 'EXECUTE') AS legacy_editor_enabled;
COMMIT;
