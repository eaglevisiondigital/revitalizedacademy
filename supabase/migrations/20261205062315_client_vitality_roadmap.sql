BEGIN;

-- The existing dashboard contact gate supplies the only identity. The definer
-- can project delivered report messages and client step labels, and follow a
-- secure assessment's journey link without reading its answers.
CREATE FUNCTION public.get_my_client_roadmap()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  member_contact_id uuid := private.client_surface_contact();
  result jsonb;
BEGIN
  IF member_contact_id IS NULL THEN
    RAISE EXCEPTION 'Active member access is required' USING ERRCODE = '42501';
  END IF;

  WITH owned_assessments AS (
    SELECT workflow.id, workflow.status, workflow.completion_percent, workflow.started_at,
      workflow.completed_at, workflow.last_activity_at, workflow.created_at
    FROM public.workflow_records AS workflow
    WHERE workflow.contact_id = member_contact_id AND workflow.workflow_type = 'vitality_assessment'
      AND (workflow.user_id IS NULL OR workflow.user_id = (SELECT auth.uid()))
  ), owned_journeys AS (
    SELECT journey.id, journey.journey_key, journey.status, journey.progress_percent, journey.started_at
    FROM public.contact_journeys AS journey
    WHERE journey.contact_id = member_contact_id
  ), owned_reports AS (
    SELECT report.id, report.journey_id, report.status, report.client_message,
      report.approved_at, report.sent_at, report.created_at
    FROM public.vitality_reports AS report
    WHERE report.contact_id = member_contact_id
      AND (report.workflow_id IS NULL OR EXISTS (SELECT 1 FROM owned_assessments WHERE id = report.workflow_id))
      AND (report.journey_id IS NULL OR EXISTS (SELECT 1 FROM owned_journeys WHERE id = report.journey_id))
  )
  SELECT jsonb_build_object(
    'assessment', (
      SELECT jsonb_build_object(
        'status', workflow.status, 'completion_percent', workflow.completion_percent,
        'started_at', workflow.started_at, 'completed_at', workflow.completed_at
      )
      FROM owned_assessments AS workflow
      WHERE workflow.status <> 'abandoned'
      ORDER BY workflow.last_activity_at DESC, workflow.created_at DESC, workflow.id
      LIMIT 1
    ),
    'report', (
      SELECT jsonb_build_object(
        'status', report.status, 'sent_at', report.sent_at, 'message', report.client_message
      )
      FROM owned_reports AS report
      WHERE report.status = 'sent'
        AND report.approved_at IS NOT NULL AND report.sent_at IS NOT NULL
      ORDER BY report.sent_at DESC, report.created_at DESC, report.id
      LIMIT 1
    ),
    'journeys', coalesce((
      SELECT jsonb_agg(jsonb_build_object(
        'name', definition.name, 'status', journey.status, 'progress_percent', journey.progress_percent,
        'steps', coalesce((
          SELECT jsonb_agg(jsonb_build_object(
            'name', step_definition.client_label, 'status', step.status,
            'due_at', step.due_at, 'completed_at', step.completed_at
          ) ORDER BY step.step_order, step.id)
          FROM public.contact_journey_steps AS step
          JOIN public.journey_step_definitions AS step_definition
            ON step_definition.journey_key = journey.journey_key AND step_definition.step_key = step.step_key
          WHERE step.journey_id = journey.id AND nullif(btrim(step_definition.client_label), '') IS NOT NULL
        ), '[]'::jsonb)
      ) ORDER BY journey.started_at DESC, journey.id)
      FROM owned_journeys AS journey
      JOIN public.journey_definitions AS definition ON definition.journey_key = journey.journey_key
      WHERE journey.journey_key = 'assessment_first'
        OR EXISTS (SELECT 1 FROM owned_reports AS report WHERE report.journey_id = journey.id)
        OR EXISTS (
          SELECT 1 FROM private.vitality_assessment_drafts AS draft
          JOIN owned_assessments AS assessment ON assessment.id = draft.workflow_id
          WHERE draft.contact_id = member_contact_id AND draft.journey_id = journey.id
            AND assessment.status <> 'abandoned'
        )
    ), '[]'::jsonb)
  ) INTO result;
  RETURN result;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_client_roadmap() FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_my_client_roadmap() TO authenticated;

COMMIT;
