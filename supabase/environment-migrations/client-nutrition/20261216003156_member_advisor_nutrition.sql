-- Existing AI Advisor and CL-12 contracts only. No question submission,
-- generation, durable context records, additional grants or model access.
BEGIN;
CREATE FUNCTION public.get_my_advisor_nutrition()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  access public.client_access;
BEGIN
  IF auth.uid() IS NULL OR private.my_ai_coach_knowledge_available() IS NOT TRUE THEN
    RAISE insufficient_privilege;
  END IF;
  access := private.client_nutrition_membership();
  IF access.contact_id IS NULL OR access.user_id IS DISTINCT FROM auth.uid()
    OR access.status IS DISTINCT FROM 'active' THEN
    RAISE insufficient_privilege;
  END IF;
  RETURN private.nutrition_diary_signals(access.contact_id);
END;
$$;
REVOKE ALL ON FUNCTION public.get_my_advisor_nutrition() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_advisor_nutrition() TO authenticated;
COMMIT;
