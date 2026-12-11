BEGIN;

CREATE OR REPLACE FUNCTION private.normalize_workout_template_categories()
RETURNS trigger LANGUAGE plpgsql SET search_path = ''
AS $$
BEGIN
  NEW.workout_type := CASE lower(btrim(NEW.workout_type))
    WHEN 'cardio' THEN 'cardio'
    WHEN 'hiit' THEN 'athletic'
    WHEN 'mobility' THEN 'range_of_motion'
    WHEN 'stretching' THEN 'prehab_rehab'
    ELSE NEW.workout_type
  END;
  NEW.category := CASE lower(btrim(NEW.category))
    WHEN 'cardio' THEN 'Cardio'
    WHEN 'hiit' THEN 'Athletic'
    WHEN 'mobility' THEN 'Range Of Motion Training (RMT)'
    WHEN 'range of motion' THEN 'Range Of Motion Training (RMT)'
    WHEN 'range_of_motion' THEN 'Range Of Motion Training (RMT)'
    WHEN 'stretching' THEN 'Prehab/Rehab'
    ELSE NEW.category
  END;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS normalize_workout_template_categories ON public.workout_templates;
CREATE TRIGGER normalize_workout_template_categories
BEFORE INSERT OR UPDATE OF workout_type, category ON public.workout_templates
FOR EACH ROW EXECUTE FUNCTION private.normalize_workout_template_categories();

UPDATE public.workout_templates
SET workout_type = workout_type, category = category
WHERE lower(btrim(workout_type)) IN ('cardio', 'hiit', 'mobility', 'stretching', 'range of motion', 'range_of_motion')
   OR lower(btrim(category)) IN ('cardio', 'hiit', 'mobility', 'stretching', 'range of motion', 'range_of_motion');

CREATE OR REPLACE VIEW public.my_upcoming_workouts WITH (security_invoker = true) AS
SELECT a.id AS workout_assignment_id, a.fitness_plan_id, a.scheduled_date,
       a.status, a.notes, w.id AS workout_id, w.title, w.description,
       w.category, w.difficulty, w.environment, w.duration_minutes, w.workout_type
FROM public.client_access ca
JOIN public.client_workout_assignments a ON a.contact_id = ca.contact_id
JOIN public.workout_templates w ON w.id = a.workout_id
WHERE ca.user_id = (SELECT auth.uid()) AND a.scheduled_date >= current_date
  AND a.scheduled_date <= current_date + 6 AND a.status <> 'cancelled'
ORDER BY a.scheduled_date, w.title;

COMMIT;
