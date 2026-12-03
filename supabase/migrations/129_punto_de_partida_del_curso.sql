-- 129: punto de partida del curso (guia de la asignatura y examen final).
--   El examen final NO puede vivir en teaching_materials: los estudiantes ven los materiales de su clase. Esta tabla es privada:
--   la lee solo el profesor dueño y escribe solo el servidor. NINGUNA politica para estudiantes.
--   Un documento por clase y tipo; volver a subirlo lo reemplaza y le quita la confirmacion.
-- Para deshacer: DROP TABLE public.course_sources;

CREATE TABLE IF NOT EXISTS public.course_sources (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  classroom_id uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  teacher_id   uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  kind         text NOT NULL CHECK (kind IN ('guide', 'final_exam')),
  filename     text NOT NULL CHECK (char_length(filename) BETWEEN 1 AND 200),
  content      text NOT NULL CHECK (char_length(content) BETWEEN 1 AND 200000),
  analysis     jsonb NOT NULL CHECK (jsonb_typeof(analysis) = 'object' AND octet_length(analysis::text) <= 400000),
  confirmed_at timestamptz,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (classroom_id, kind)
);

ALTER TABLE public.course_sources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS course_sources_teacher_select ON public.course_sources;
CREATE POLICY course_sources_teacher_select ON public.course_sources
  FOR SELECT USING (EXISTS (SELECT 1 FROM public.classrooms c WHERE c.id = classroom_id AND c.teacher_id = auth.uid()));

REVOKE ALL ON TABLE public.course_sources FROM anon, authenticated;
GRANT SELECT ON TABLE public.course_sources TO authenticated;

COMMENT ON TABLE public.course_sources IS 'Guia de la asignatura y examen final de una clase. El examen es secreto: solo lo lee el profesor dueño y el servidor; nunca un estudiante.';
