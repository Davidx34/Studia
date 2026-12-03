-- 130: que modelo de IA escribio cada generacion, y si fue uno de respaldo. Sin contenido ni datos de estudiantes.
--   Lo escribe el servidor; lo lee el profesor dueño de la clase. La app funciona igual si esta tabla no existe.
-- Para deshacer: DROP TABLE public.ai_generation_log;

CREATE TABLE IF NOT EXISTS public.ai_generation_log (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  created_at   timestamptz NOT NULL DEFAULT now(),
  task         text NOT NULL CHECK (task IN ('course_source', 'exam_questions', 'lesson_questions')),
  classroom_id uuid REFERENCES public.classrooms(id) ON DELETE CASCADE,
  module_id    uuid REFERENCES public.content_modules(id) ON DELETE CASCADE,
  provider     text NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 40),
  model        text NOT NULL CHECK (char_length(model) BETWEEN 1 AND 120),
  fallback     boolean NOT NULL DEFAULT false
);

CREATE INDEX IF NOT EXISTS idx_ai_generation_log_classroom ON public.ai_generation_log (classroom_id, created_at DESC);

ALTER TABLE public.ai_generation_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ai_generation_log_teacher_select ON public.ai_generation_log;
CREATE POLICY ai_generation_log_teacher_select ON public.ai_generation_log
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.classrooms c WHERE c.id = classroom_id AND c.teacher_id = auth.uid()));

REVOKE ALL ON TABLE public.ai_generation_log FROM anon, authenticated;
GRANT SELECT ON TABLE public.ai_generation_log TO authenticated;
