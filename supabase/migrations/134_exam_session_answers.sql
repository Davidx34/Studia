-- Lo que el estudiante ESCRIBIO en una evaluacion (respuesta corta y completar), para que su profesor lo pueda leer.
-- Aditiva: no cambia exam_sessions ni close_exam_session. Solo escribe el servidor (llave de servicio); el profesor de la clase solo lee.

CREATE TABLE IF NOT EXISTS public.exam_session_answers (
  session_id uuid PRIMARY KEY REFERENCES public.exam_sessions(id) ON DELETE CASCADE,
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  answers jsonb NOT NULL CHECK (jsonb_typeof(answers) = 'object' AND pg_column_size(answers) <= 65536),
  ai_accepted text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS exam_session_answers_classroom_idx ON public.exam_session_answers (classroom_id, created_at DESC);
CREATE INDEX IF NOT EXISTS exam_session_answers_student_idx ON public.exam_session_answers (student_id);

ALTER TABLE public.exam_session_answers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS exam_session_answers_teacher_select ON public.exam_session_answers;
CREATE POLICY exam_session_answers_teacher_select ON public.exam_session_answers
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.classrooms c WHERE c.id = classroom_id AND c.teacher_id = (SELECT auth.uid())));

REVOKE ALL ON public.exam_session_answers FROM anon, authenticated;
GRANT SELECT ON public.exam_session_answers TO authenticated;
