BEGIN;

CREATE TABLE public.member_lesson_workspace (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  enrollment_id uuid NOT NULL REFERENCES public.client_course_enrollments(id) ON DELETE CASCADE,
  lesson_id uuid NOT NULL REFERENCES public.learning_lessons(id) ON DELETE CASCADE,
  notes text NOT NULL DEFAULT '' CHECK (length(notes) <= 10000),
  answers jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(answers) = 'object' AND octet_length(answers::text) <= 262144),
  playback_seconds integer NOT NULL DEFAULT 0 CHECK (playback_seconds >= 0),
  PRIMARY KEY (user_id, enrollment_id, lesson_id)
);

ALTER TABLE public.member_lesson_workspace ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.member_lesson_workspace FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, UPDATE ON TABLE public.member_lesson_workspace TO authenticated;

-- Personal notes and answers belong to the signed-in learner, including
-- when another user has staff access or is linked to the same contact.
CREATE POLICY member_lesson_workspace_owner ON public.member_lesson_workspace
  FOR ALL TO authenticated
  USING (
    user_id = (SELECT auth.uid())
    AND (SELECT public.member_paid_access_allowed())
    AND EXISTS (
      SELECT 1 FROM public.my_course_lessons AS lesson
      WHERE lesson.enrollment_id = member_lesson_workspace.enrollment_id
        AND lesson.lesson_id = member_lesson_workspace.lesson_id
    )
  );

COMMIT;
