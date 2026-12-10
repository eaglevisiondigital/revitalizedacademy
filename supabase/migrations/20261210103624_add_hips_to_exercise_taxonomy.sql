BEGIN;

ALTER TABLE public.exercise_catalog
  DROP CONSTRAINT exercise_rva_muscles,
  ADD CONSTRAINT exercise_rva_muscles CHECK (
    rva_muscles <@ ARRAY[
      'Neck', 'Shoulders', 'Chest', 'Upper Back', 'Lats', 'Biceps', 'Triceps',
      'Forearms & Grip', 'Abdominals', 'Spinal / Lower Back', 'Glutes', 'Hips',
      'Hip Flexors', 'Hip Adductors & Abductors', 'Quadriceps', 'Hamstrings',
      'Calves & Lower Leg', 'Feet & Ankles'
    ]::text[]
  );

COMMIT;
