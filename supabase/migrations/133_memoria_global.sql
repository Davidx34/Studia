-- 133: memoria global (opcion A, pedido del dueño 2026-12-05). TODAS las clases aportan, sin opcion de desactivarlo: nombres de conceptos, conteos de tipos de error y resultados
-- agregados por tipo de pregunta. Nunca textos, materiales, preguntas ni identificadores de personas. Por ahora solo ACUMULA: nada de esto entra al generador de otras clases.
--   Anonimato: las vistas solo muestran lo que viene de al menos 2 profesores distintos. Se excluyen las clases [CARGA], [PRUEBA] y [DEMO] y las cuentas de prueba @studia.test (docentes o estudiantes). Borrar una clase borra su aporte.
--   Todo es solo de servidor. Las clases que ya tienen memoria se encolan una vez para aportar (la 132 la reconstruye sin volver a leer lo que no cambio).
-- Para deshacer: DROP VIEW public.global_memory_concepts, public.global_memory_errors, public.global_memory_results; DROP TABLE public.global_memory_contributions; DROP FUNCTION public.is_test_account(uuid);

CREATE TABLE IF NOT EXISTS public.global_memory_contributions (
  classroom_id uuid PRIMARY KEY REFERENCES public.classrooms(id) ON DELETE CASCADE,
  concepts     jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(concepts) = 'array' AND pg_column_size(concepts) < 200000),
  errors       jsonb NOT NULL DEFAULT '{}'::jsonb CHECK (jsonb_typeof(errors) = 'object' AND pg_column_size(errors) < 4000),
  updated_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.global_memory_contributions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.global_memory_contributions FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.is_test_account(p_user uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (SELECT 1 FROM auth.users u WHERE u.id = p_user AND u.email LIKE '%@studia.test');
$f$;
REVOKE ALL ON FUNCTION public.is_test_account(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_test_account(uuid) TO service_role;

CREATE OR REPLACE VIEW public.global_memory_concepts WITH (security_invoker = true) AS
SELECT x->>'key' AS concept_key, min(x->>'name') AS name, count(DISTINCT c.id) AS n_classes, count(DISTINCT c.teacher_id) AS n_teachers
FROM public.global_memory_contributions g
JOIN public.classrooms c ON c.id = g.classroom_id AND c.name !~ '^\[(CARGA|PRUEBA|DEMO)\]' AND NOT public.is_test_account(c.teacher_id)
CROSS JOIN LATERAL jsonb_array_elements(g.concepts) x
GROUP BY 1
HAVING count(DISTINCT c.teacher_id) >= 2;

CREATE OR REPLACE VIEW public.global_memory_errors WITH (security_invoker = true) AS
SELECT e.key AS category, sum(e.value::integer) AS total, count(DISTINCT c.id) AS n_classes, count(DISTINCT c.teacher_id) AS n_teachers
FROM public.global_memory_contributions g
JOIN public.classrooms c ON c.id = g.classroom_id AND c.name !~ '^\[(CARGA|PRUEBA|DEMO)\]' AND NOT public.is_test_account(c.teacher_id)
CROSS JOIN LATERAL jsonb_each_text(g.errors) e
GROUP BY 1
HAVING count(DISTINCT c.teacher_id) >= 2;

CREATE OR REPLACE VIEW public.global_memory_results WITH (security_invoker = true) AS
SELECT q.type AS question_type, count(*) AS attempts, round(avg(a.was_correct::integer)::numeric, 4) AS correct_rate, count(DISTINCT c.id) AS n_classes, count(DISTINCT c.teacher_id) AS n_teachers
FROM public.question_attempts a
JOIN public.lesson_questions q ON q.id = a.question_id
JOIN public.classrooms c ON c.id = a.classroom_id AND c.name !~ '^\[(CARGA|PRUEBA|DEMO)\]' AND NOT public.is_test_account(c.teacher_id)
WHERE q.type IS NOT NULL AND NOT public.is_test_account(a.student_id)
GROUP BY 1
HAVING count(DISTINCT c.teacher_id) >= 2;

REVOKE ALL ON public.global_memory_concepts, public.global_memory_errors, public.global_memory_results FROM anon, authenticated;

INSERT INTO public.class_memory_queue (classroom_id, due_at)
SELECT classroom_id, now() FROM public.class_memory
ON CONFLICT (classroom_id) DO UPDATE SET due_at = now(), attempts = 0;
