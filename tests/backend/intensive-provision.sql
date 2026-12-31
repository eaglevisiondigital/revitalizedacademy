-- Disposable local PostgreSQL only. Supply managed Auth and journey reference data.

ALTER TABLE auth.users ADD COLUMN IF NOT EXISTS role text, ADD COLUMN IF NOT EXISTS aud text,
  ADD COLUMN IF NOT EXISTS is_anonymous boolean;
INSERT INTO public.journey_definitions(journey_key,name,audience)
  VALUES('direct_membership','Local membership','client') ON CONFLICT DO NOTHING;
INSERT INTO public.journey_step_definitions(journey_key,step_key,step_order,name,step_type,required)
  VALUES('direct_membership','application_capture',1,'Contact','form',true),
    ('direct_membership','payment_agreement',2,'Agreement','form',true) ON CONFLICT DO NOTHING;
INSERT INTO public.staff_permission_catalog(permission_key,label,category)
  SELECT k,k,'Finance' FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k ON CONFLICT DO NOTHING;
INSERT INTO public.staff_role_permission_defaults(role,permission_key,allowed)
  SELECT 'owner',k,true FROM unnest(ARRAY['finance.view','finance.manage','crm.view']) k
  ON CONFLICT(role,permission_key) DO UPDATE SET allowed=true;
UPDATE private.payment_configuration SET enabled=true WHERE singleton AND provider_mode='sandbox';
