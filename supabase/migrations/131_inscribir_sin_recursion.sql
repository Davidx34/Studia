-- 131: el docente no podia inscribir a un estudiante que ya tenia cuenta ("infinite recursion detected in policy for relation class_enrollments").
--   La politica de insercion consultaba public.classrooms, y la politica de lectura de classrooms consulta class_enrollments: un ciclo.
--   Ahora la comprobacion "esta clase es mia" la hace una funcion SECURITY DEFINER (no aplica politicas), que solo responde sobre quien llama.
--   Las reglas no cambian: solo el dueño de la clase inscribe, y a su propio nombre. El estudiante sigue entrando por join_classroom_by_code.
-- Para deshacer: restaurar la politica anterior de class_enrollments_insert y DROP FUNCTION public.teaches_classroom(uuid).

CREATE OR REPLACE FUNCTION public.teaches_classroom(p_classroom_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
  SELECT EXISTS (
    SELECT 1 FROM public.classrooms c
    WHERE c.id = p_classroom_id AND c.teacher_id = auth.uid()
  );
$function$;

REVOKE ALL ON FUNCTION public.teaches_classroom(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.teaches_classroom(uuid) TO authenticated, service_role;

ALTER POLICY class_enrollments_insert ON public.class_enrollments
  WITH CHECK (teacher_id = (SELECT auth.uid()) AND public.teaches_classroom(classroom_id));
