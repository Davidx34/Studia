-- 117: control academico — cruce con la app de aprendizaje. Sobre 106-116.
--   Una asignacion (curso + asignatura) se vincula a UNA clase de aprendizaje; un estudiante del colegio, a su cuenta de estudiante de Stud.ia.
--   Con eso: ver que se esta ensenando (modulos) y como van los estudiantes vinculados, y proponer una actividad de la planilla con los puntajes de la app.
--   El docente SIEMPRE revisa antes de que algo entre a la planilla: aqui no se escribe ninguna nota (la planilla usa sus propias funciones).
--   Datos de rendimiento: los ven quienes ya ven esa planilla. El panorama por grado muestra avance y participacion, no clasifica docentes.
-- Para deshacer: DROP FUNCTION public.escolar_aprendizaje(uuid), public.escolar_vincular_clase(uuid, uuid), public.escolar_vincular_estudiante(uuid, text), public.escolar_panorama_aprendizaje(uuid);
--   ALTER TABLE escolar.asignacion DROP COLUMN classroom_id.

ALTER TABLE escolar.asignacion ADD COLUMN IF NOT EXISTS classroom_id uuid REFERENCES public.classrooms(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_asignacion_classroom ON escolar.asignacion(classroom_id) WHERE classroom_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.escolar_aprendizaje(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s record;
  v_clase uuid;
  v_es_docente boolean;
  v_es_coord boolean;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT x.classroom_id, d.usuario_id INTO s FROM escolar.asignacion x LEFT JOIN escolar.persona d ON d.id = x.docente_id WHERE x.id = p_asignacion;
  v_clase := s.classroom_id;
  v_es_docente := s.usuario_id = (SELECT auth.uid());
  v_es_coord := escolar.tiene_rol(v.institucion_id, ARRAY['coordinador']);
  RETURN jsonb_build_object(
    'puede_vincular', v_es_docente OR v_es_coord,
    'puede_vincular_cuentas', escolar.tiene_rol(v.institucion_id, ARRAY['coordinador', 'secretaria']),
    'clase', (SELECT jsonb_build_object('id', c.id, 'nombre', c.name) FROM public.classrooms c WHERE c.id = v_clase),
    'candidatas', CASE WHEN v_es_docente OR v_es_coord THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.name) ORDER BY c.name), '[]'::jsonb) FROM public.classrooms c
      WHERE c.is_active AND (CASE WHEN v_es_coord THEN c.teacher_id IN (SELECT m.usuario_id FROM escolar.membresia m WHERE m.institucion_id = v.institucion_id) ELSE c.teacher_id = (SELECT auth.uid()) END)) ELSE '[]'::jsonb END,
    'modulos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.title) ORDER BY m.order_index, m.created_at), '[]'::jsonb) FROM public.content_modules m WHERE m.classroom_id = v_clase AND m.is_active),
    'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'vinculado', e.usuario_id IS NOT NULL,
        'inscrito', e.usuario_id IS NOT NULL AND EXISTS (SELECT 1 FROM public.class_enrollments ce WHERE ce.classroom_id = v_clase AND ce.student_id = e.usuario_id),
        'puntajes', coalesce((SELECT jsonb_object_agg(sp.module_id, sp.best_score) FROM public.student_progress sp JOIN public.content_modules cm ON cm.id = sp.module_id AND cm.classroom_id = v_clase AND cm.is_active
                              WHERE sp.student_id = e.usuario_id AND sp.attempts > 0 AND sp.best_score IS NOT NULL), '{}'::jsonb),
        'completados', (SELECT count(*) FROM public.student_progress sp JOIN public.content_modules cm ON cm.id = sp.module_id AND cm.classroom_id = v_clase AND cm.is_active WHERE sp.student_id = e.usuario_id AND sp.status = 'completed'),
        'ultima', (SELECT max(sp.last_attempt_at) FROM public.student_progress sp JOIN public.content_modules cm ON cm.id = sp.module_id AND cm.classroom_id = v_clase WHERE sp.student_id = e.usuario_id)
      ) ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'));
END
$f$;

-- p_clase NULL desvincula. El docente vincula solo clases suyas; coordinacion, las de cualquier docente del colegio.
CREATE OR REPLACE FUNCTION public.escolar_vincular_clase(p_asignacion uuid, p_clase uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s record;
  v_ok boolean;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT d.usuario_id INTO s FROM escolar.asignacion x LEFT JOIN escolar.persona d ON d.id = x.docente_id WHERE x.id = p_asignacion;
  IF NOT (s.usuario_id = (SELECT auth.uid()) OR escolar.tiene_rol(v.institucion_id, ARRAY['coordinador'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_clase IS NOT NULL THEN
    v_ok := EXISTS (SELECT 1 FROM public.classrooms c WHERE c.id = p_clase AND c.is_active
      AND (c.teacher_id = (SELECT auth.uid()) OR (escolar.tiene_rol(v.institucion_id, ARRAY['coordinador']) AND c.teacher_id IN (SELECT m.usuario_id FROM escolar.membresia m WHERE m.institucion_id = v.institucion_id))));
    IF NOT v_ok THEN
      RAISE EXCEPTION 'clase_no_disponible' USING ERRCODE = '22023';
    END IF;
  END IF;
  UPDATE escolar.asignacion x SET classroom_id = p_clase WHERE x.id = p_asignacion;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_vincular_estudiante(p_persona uuid, p_correo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_usuario uuid;
BEGIN
  SELECT x.institucion_id INTO v_institucion FROM escolar.persona x WHERE x.id = p_persona AND EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.estudiante_id = x.id);
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.id INTO v_usuario FROM public.profiles p WHERE lower(p.email) = lower(btrim(coalesce(p_correo, ''))) AND p.role = 'student';
  -- La misma respuesta si no existe, no es de estudiante o ya esta vinculada.
  IF v_usuario IS NULL OR EXISTS (SELECT 1 FROM escolar.persona o WHERE o.institucion_id = v_institucion AND o.usuario_id = v_usuario AND o.id <> p_persona) THEN
    RAISE EXCEPTION 'cuenta_no_disponible' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.persona x SET usuario_id = v_usuario WHERE x.id = p_persona;
END
$f$;

-- Por grado y asignatura: cuantos cursos tienen clase vinculada, cuantos estudiantes, avance y participacion. Sin puntajes por docente.
CREATE OR REPLACE FUNCTION public.escolar_panorama_aprendizaje(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH cursos AS (
      SELECT s.id, s.classroom_id, g.id AS grupo_id, g.grado, g.letra, sub.nombre AS asignatura
      FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
    ), mod AS (
      SELECT c.classroom_id, count(*) AS n, max(m.created_at) AS ultima FROM (SELECT DISTINCT classroom_id FROM cursos WHERE classroom_id IS NOT NULL) c
      JOIN public.content_modules m ON m.classroom_id = c.classroom_id AND m.is_active GROUP BY c.classroom_id
    ), est AS (
      SELECT c.id AS asignacion_id, e.usuario_id FROM cursos c JOIN escolar.matricula ma ON ma.grupo_id = c.grupo_id AND ma.estado = 'activa'
      JOIN escolar.persona e ON e.id = ma.estudiante_id AND e.usuario_id IS NOT NULL WHERE c.classroom_id IS NOT NULL
    ), prog AS (
      SELECT e.asignacion_id, e.usuario_id, count(*) FILTER (WHERE sp.status = 'completed') AS completados, avg(sp.best_score) FILTER (WHERE sp.attempts > 0 AND sp.best_score IS NOT NULL) AS promedio,
             max(sp.last_attempt_at) AS ultima
      FROM est e JOIN cursos c ON c.id = e.asignacion_id
      LEFT JOIN public.content_modules cm ON cm.classroom_id = c.classroom_id AND cm.is_active
      LEFT JOIN public.student_progress sp ON sp.module_id = cm.id AND sp.student_id = e.usuario_id
      GROUP BY e.asignacion_id, e.usuario_id
    )
    SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado, q.letra, q.asignatura), '[]'::jsonb) FROM (
      SELECT c.id AS asignacion, c.grado, c.letra, c.asignatura, c.classroom_id IS NOT NULL AS vinculada, coalesce(m.n, 0) AS modulos, m.ultima AS ultima_publicacion,
             (SELECT count(*) FROM prog p WHERE p.asignacion_id = c.id) AS vinculados,
             (SELECT count(*) FROM prog p WHERE p.asignacion_id = c.id AND p.ultima IS NOT NULL) AS con_datos,
             (SELECT count(*) FROM prog p WHERE p.asignacion_id = c.id AND p.ultima > now() - interval '14 days') AS activos,
             (SELECT round(avg(p.completados::numeric / nullif(m.n, 0)) * 100) FROM prog p WHERE p.asignacion_id = c.id) AS completado,
             (SELECT round(avg(p.promedio)) FROM prog p WHERE p.asignacion_id = c.id) AS promedio
      FROM cursos c LEFT JOIN mod m ON m.classroom_id = c.classroom_id) q);
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_aprendizaje(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_vincular_clase(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_vincular_estudiante(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_panorama_aprendizaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_aprendizaje(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_vincular_clase(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_vincular_estudiante(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_panorama_aprendizaje(uuid) TO authenticated;
