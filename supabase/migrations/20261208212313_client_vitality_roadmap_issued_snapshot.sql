BEGIN;

-- The isolated preview accepts only already issued presentation data. This
-- private version store follows the staged Roadmap release foundation. It has
-- no writer API and does not read or release internal founder-review drafts.
CREATE TABLE private.vitality_roadmap_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid NOT NULL REFERENCES public.vitality_reports(id) ON DELETE CASCADE,
  contact_id uuid NOT NULL REFERENCES public.contacts(id) ON DELETE CASCADE,
  source_workflow_id uuid REFERENCES public.workflow_records(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft', 'needs_clarification', 'under_review', 'approved', 'released')),
  scoring_version text,
  approved_snapshot jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(approved_snapshot) = 'object'),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  released_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (report_id, version),
  CHECK (state NOT IN ('approved', 'released') OR (
    approved_by IS NOT NULL AND approved_at IS NOT NULL AND nullif(btrim(scoring_version), '') IS NOT NULL
  )),
  CHECK (state <> 'released' OR (released_at IS NOT NULL AND approved_at <= released_at))
);

ALTER TABLE private.vitality_roadmap_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE private.vitality_roadmap_versions FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION private.freeze_released_vitality_roadmap_version()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  RAISE EXCEPTION 'A released Vitality Roadmap version is immutable' USING ERRCODE = '55000';
END;
$$;

REVOKE ALL ON FUNCTION private.freeze_released_vitality_roadmap_version() FROM PUBLIC, anon, authenticated, service_role;
CREATE TRIGGER freeze_released_vitality_roadmap_version
  BEFORE UPDATE ON private.vitality_roadmap_versions
  FOR EACH ROW WHEN (OLD.state = 'released')
  EXECUTE FUNCTION private.freeze_released_vitality_roadmap_version();

-- Project only the member-facing values. Internal assessment evidence, review
-- notes, source references and arbitrary snapshot keys cannot leave this API.
CREATE FUNCTION private.client_roadmap_issued_results(p_report_id uuid, p_contact_id uuid, p_workflow_id uuid)
RETURNS jsonb LANGUAGE sql STABLE SET search_path = ''
AS $$
  WITH issued AS (
    SELECT approved_snapshot AS snapshot
    FROM private.vitality_roadmap_versions
    WHERE report_id = p_report_id AND contact_id = p_contact_id
      AND source_workflow_id IS NOT DISTINCT FROM p_workflow_id
      AND state = 'released' AND released_at <= statement_timestamp()
    ORDER BY version DESC
    LIMIT 1
  )
  SELECT jsonb_strip_nulls(jsonb_build_object(
    'score', CASE WHEN jsonb_typeof(snapshot->'score') = 'number'
      AND snapshot->'score' BETWEEN '0'::jsonb AND '100'::jsonb THEN snapshot->'score' END,
    'chart', (
      SELECT jsonb_agg(jsonb_build_object(
        'label', left(btrim(entry->>'label'), 120), 'score', entry->'score'
      ) ORDER BY sorted.position)
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(snapshot->'chart') = 'array' THEN snapshot->'chart' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS sorted(entry, position)
      WHERE sorted.position <= 12 AND jsonb_typeof(entry->'label') = 'string'
        AND nullif(btrim(entry->>'label'), '') IS NOT NULL
        AND jsonb_typeof(entry->'score') = 'number' AND entry->'score' BETWEEN '0'::jsonb AND '100'::jsonb
    ),
    'recommendations', (
      SELECT jsonb_agg(jsonb_build_object(
        'title', left(btrim(entry->>'title'), 140),
        'description', CASE WHEN jsonb_typeof(entry->'description') = 'string'
          THEN left(btrim(entry->>'description'), 2000) END
      ) ORDER BY sorted.position)
      FROM jsonb_array_elements(
        CASE WHEN jsonb_typeof(snapshot->'recommendations') = 'array' THEN snapshot->'recommendations' ELSE '[]'::jsonb END
      ) WITH ORDINALITY AS sorted(entry, position)
      WHERE sorted.position <= 20 AND jsonb_typeof(entry->'title') = 'string'
        AND nullif(btrim(entry->>'title'), '') IS NOT NULL
    )
  ))
  FROM issued;
$$;

REVOKE ALL ON FUNCTION private.client_roadmap_issued_results(uuid, uuid, uuid) FROM PUBLIC, anon, authenticated, service_role;

-- Keep the existing ownership and delivered-report filters. The unified
-- workspace can also open Roadmap under its existing tagged-member gate.
CREATE OR REPLACE FUNCTION public.get_my_client_roadmap()
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  member_contact_id uuid := coalesce(
    (public.get_my_client_migration_access()->>'contact_id')::uuid,
    private.client_surface_contact()
  );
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
    SELECT report.id, report.contact_id, report.workflow_id, report.journey_id, report.status,
      report.client_message, report.approved_at, report.sent_at, report.created_at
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
      ) || coalesce(private.client_roadmap_issued_results(report.id, report.contact_id, report.workflow_id), '{}'::jsonb)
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
