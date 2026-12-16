BEGIN;

-- Install only alongside the released Health Mission schema. Keep either
-- existing start-date clock (UTC or member-local), staff scope, row locks,
-- completion restrictions and all function permissions unchanged.
DO $migration$
DECLARE
  definition text;
  source_hash text;
BEGIN
  SELECT pg_get_functiondef(oid), md5(replace(prosrc,
    'private.member_today(p_contact_id) >= mission.starts_on', 'current_date >= mission.starts_on'))
    INTO definition, source_hash
    FROM pg_proc WHERE oid = 'private.set_client_health_mission(uuid,date,jsonb)'::regprocedure;
  IF source_hash IS DISTINCT FROM 'eca36cfb7c5558df59e72f3f80f1a972' THEN
    RAISE EXCEPTION 'Reconcile the changed Health Mission editor before installing multiline fields';
  END IF;

  -- Four targets and sixteen habits total 24,000 characters. Allow for
  -- six-byte JSON escapes and the envelope while retaining a payload cap.
  definition := replace(definition, 'octet_length(p_milestones::text) > 10000',
    'octet_length(p_milestones::text) > 150000');
  definition := replace(definition, '1 AND 240', '1 AND 2000');
  definition := replace(definition, 'up to 240 characters', 'up to 2000 characters');
  definition := replace(definition, '1 AND 100', '1 AND 1000');
  definition := replace(definition, 'up to 100 characters', 'up to 1000 characters');

  -- Preserve internal spaces and line breaks. Collapse whitespace only for
  -- the case-insensitive comparison of the four habit names.
  definition := replace(definition, $old$btrim(regexp_replace(item->>'target', '\s+', ' ', 'g'))$old$,
    $new$btrim(item->>'target', E' \n\r\t\f\013')$new$);
  definition := replace(definition, $old$btrim(regexp_replace(habit.value, '\s+', ' ', 'g'))$old$,
    $new$btrim(habit.value, E' \n\r\t\f\013')$new$);
  definition := replace(definition, 'count(DISTINCT lower(title))',
    $new$count(DISTINCT lower(regexp_replace(title, '\s+', ' ', 'g')))$new$);
  EXECUTE definition;
END;
$migration$;

ALTER TABLE private.health_mission_milestones
  DROP CONSTRAINT health_mission_milestones_target_check,
  ADD CONSTRAINT health_mission_milestones_target_check CHECK (char_length(target) BETWEEN 1 AND 2000);
ALTER TABLE private.health_mission_habits
  DROP CONSTRAINT health_mission_habits_title_check,
  ADD CONSTRAINT health_mission_habits_title_check CHECK (char_length(title) BETWEEN 1 AND 1000);

COMMIT;
