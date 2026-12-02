-- 124: control academico — seguimiento de coordinacion por area y trazabilidad del aprendizaje. Sobre 106-123. Solo lectura.
--   escolar_coordinacion: por curso del area (rectoria: todos), la actividad academica registrada, resultados y uso de la app; y estudiantes en riesgo.
--     Muestra HECHOS (que se registro y cuando) para acompanar; no califica ni ordena docentes.
--   escolar_trazabilidad: el recorrido de un curso, tema por tema en su orden: quienes lo intentaron y completaron, puntaje, intentos, aciertos y conceptos flojos;
--     y la evolucion de las definitivas por periodo. La ven el docente del curso, la coordinacion de su area y rectoria.
-- Para deshacer: DROP FUNCTION public.escolar_coordinacion(uuid, uuid), public.escolar_trazabilidad(uuid).

CREATE OR REPLACE FUNCTION public.escolar_coordinacion(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_rector boolean;
  v_apr smallint;
  v_ids uuid[];
BEGIN
  v_rector := escolar.tiene_rol(p_institucion, ARRAY['rector']);
  IF NOT (v_rector OR escolar.tiene_rol(p_institucion, ARRAY['coordinador']))
     OR NOT EXISTS (SELECT 1 FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion AND al.activo) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT i.nota_aprobacion INTO v_apr FROM escolar.institucion i WHERE i.id = p_institucion;
  SELECT array_agg(s.id) INTO v_ids FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
    WHERE v_rector OR escolar.coordina(p_institucion, s.asignatura_id);
  v_ids := coalesce(v_ids, ARRAY[]::uuid[]);
  RETURN (
    WITH cur AS (
      SELECT s.id, s.classroom_id, s.grupo_id, g.grado, g.letra, sub.nombre AS asignatura, sub.area,
             nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), '') AS docente
      FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id LEFT JOIN escolar.persona d ON d.id = s.docente_id
      WHERE s.id = ANY (v_ids)
    ), mat AS (
      SELECT m.grupo_id, count(*) AS n FROM escolar.matricula m WHERE m.estado = 'activa' AND m.grupo_id IN (SELECT grupo_id FROM cur) GROUP BY m.grupo_id
    ), act AS (
      SELECT a.asignacion_id, count(*) AS n FROM escolar.actividad a WHERE a.asignacion_id = ANY (v_ids) AND a.periodo_id = p_periodo AND a.anulada_en IS NULL GROUP BY a.asignacion_id
    ), nts AS (
      SELECT a.asignacion_id, count(*) AS n, max(n.actualizado_en) AS ultima FROM escolar.actividad a JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
      WHERE a.asignacion_id = ANY (v_ids) AND a.periodo_id = p_periodo AND a.anulada_en IS NULL GROUP BY a.asignacion_id
    ), ses AS (
      SELECT s.asignacion_id, count(*) AS n, max(s.fecha) AS ultima FROM escolar.sesion_clase s WHERE s.asignacion_id = ANY (v_ids) GROUP BY s.asignacion_id
    ), def AS (
      SELECT * FROM escolar.definitivas_periodo(p_periodo, v_ids)
    ), res AS (
      SELECT d.asignacion_id, round(avg(d.valor)) AS promedio, count(*) FILTER (WHERE d.valor < v_apr) AS reprobados, count(*) AS con_nota FROM def d GROUP BY d.asignacion_id
    ), com AS (
      SELECT c.asignacion_id, count(*) AS n FROM escolar.comunicado c WHERE c.asignacion_id = ANY (v_ids) AND c.retirado_en IS NULL GROUP BY c.asignacion_id
    ), mods AS (
      SELECT m.classroom_id, count(*) AS n, max(m.created_at) AS ultima FROM public.content_modules m WHERE m.is_active AND m.classroom_id IN (SELECT classroom_id FROM cur WHERE classroom_id IS NOT NULL) GROUP BY m.classroom_id
    ), uso AS (
      SELECT c.id AS asignacion_id, count(DISTINCT e.usuario_id) FILTER (WHERE sp.last_attempt_at > now() - interval '14 days') AS activos, round(avg(sp.best_score) FILTER (WHERE sp.attempts > 0)) AS puntaje
      FROM cur c JOIN escolar.matricula ma ON ma.grupo_id = c.grupo_id AND ma.estado = 'activa' JOIN escolar.persona e ON e.id = ma.estudiante_id AND e.usuario_id IS NOT NULL
      JOIN public.content_modules cm ON cm.classroom_id = c.classroom_id AND cm.is_active JOIN public.student_progress sp ON sp.module_id = cm.id AND sp.student_id = e.usuario_id
      GROUP BY c.id
    ), riesgo AS (
      SELECT d.estudiante_id, count(*) FILTER (WHERE d.valor < v_apr) AS reprobadas, round(avg(d.valor)) AS promedio FROM def d GROUP BY d.estudiante_id HAVING count(*) FILTER (WHERE d.valor < v_apr) >= 2
    )
    SELECT jsonb_build_object(
      'alcance', CASE WHEN v_rector THEN '[]'::jsonb ELSE (SELECT coalesce(jsonb_agg(ca.area ORDER BY ca.area), '[]'::jsonb) FROM escolar.coordinacion_area ca WHERE ca.institucion_id = p_institucion AND ca.usuario_id = (SELECT auth.uid())) END,
      'cursos', (SELECT coalesce(jsonb_agg(jsonb_build_object('asignacion', c.id, 'grado', c.grado, 'letra', c.letra, 'asignatura', c.asignatura, 'area', c.area, 'docente', c.docente,
          'estudiantes', coalesce(mat.n, 0), 'actividades', coalesce(act.n, 0), 'notas', coalesce(nts.n, 0), 'ultima_nota', nts.ultima, 'clases', coalesce(ses.n, 0), 'ultima_clase', ses.ultima,
          'promedio', res.promedio, 'reprobados', coalesce(res.reprobados, 0), 'con_nota', coalesce(res.con_nota, 0), 'comunicados', coalesce(com.n, 0),
          'vinculada', c.classroom_id IS NOT NULL, 'modulos', coalesce(mods.n, 0), 'ultimo_modulo', mods.ultima, 'activos', coalesce(uso.activos, 0), 'puntaje_app', uso.puntaje)
          ORDER BY c.grado, c.letra, c.asignatura), '[]'::jsonb)
        FROM cur c LEFT JOIN mat ON mat.grupo_id = c.grupo_id LEFT JOIN act ON act.asignacion_id = c.id LEFT JOIN nts ON nts.asignacion_id = c.id LEFT JOIN ses ON ses.asignacion_id = c.id
        LEFT JOIN res ON res.asignacion_id = c.id LEFT JOIN com ON com.asignacion_id = c.id LEFT JOIN mods ON mods.classroom_id = c.classroom_id LEFT JOIN uso ON uso.asignacion_id = c.id),
      'riesgo', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.reprobadas DESC, q.promedio), '[]'::jsonb) FROM (
        SELECT e.id, e.apellidos || ' ' || e.nombres AS nombre, (SELECT g.grado::text || g.letra FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id WHERE m.estudiante_id = e.id AND m.estado = 'activa' LIMIT 1) AS grupo,
               r.reprobadas, r.promedio,
               (SELECT count(*) FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id WHERE a.estudiante_id = e.id AND a.estado <> 'asistio' AND a.justificacion IS NULL AND sc.asignacion_id = ANY (v_ids)) AS faltas,
               (SELECT count(*) FROM escolar.observacion_estudiante oe WHERE oe.estudiante_id = e.id) AS observaciones
        FROM riesgo r JOIN escolar.persona e ON e.id = r.estudiante_id ORDER BY r.reprobadas DESC, r.promedio LIMIT 100) q)));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_trazabilidad(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_clase uuid;
  v_apr smallint;
  v_cuentas uuid[];
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT (v.puede_editar OR escolar.tiene_rol(v.institucion_id, ARRAY['rector'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT s.classroom_id INTO v_clase FROM escolar.asignacion s WHERE s.id = p_asignacion;
  SELECT i.nota_aprobacion INTO v_apr FROM escolar.institucion i WHERE i.id = v.institucion_id;
  SELECT coalesce(array_agg(e.usuario_id), ARRAY[]::uuid[]) INTO v_cuentas FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id
    WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa' AND e.usuario_id IS NOT NULL;
  RETURN jsonb_build_object(
    'clase', (SELECT c.name FROM public.classrooms c WHERE c.id = v_clase),
    'estudiantes', (SELECT count(*) FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'),
    'con_cuenta', coalesce(array_length(v_cuentas, 1), 0),
    'periodos', (SELECT coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'nombre', p.nombre, 'cerrado', p.cerrado, 'promedio', r.promedio, 'reprobados', r.reprobados, 'total', r.total) ORDER BY p.numero), '[]'::jsonb)
      FROM escolar.periodo p CROSS JOIN LATERAL (SELECT round(avg(x.valor)) AS promedio, count(*) FILTER (WHERE x.valor < v_apr) AS reprobados, count(*) AS total FROM escolar.definitivas_periodo(p.id, ARRAY[p_asignacion]) x) r
      WHERE p.anio_id = v.anio_id AND r.total > 0),
    'modulos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'titulo', m.title, 'publicado', m.created_at,
          'intentaron', (SELECT count(*) FROM public.student_progress sp WHERE sp.module_id = m.id AND sp.student_id = ANY (v_cuentas) AND sp.attempts > 0),
          'completaron', (SELECT count(*) FROM public.student_progress sp WHERE sp.module_id = m.id AND sp.student_id = ANY (v_cuentas) AND sp.status = 'completed'),
          'puntaje', (SELECT round(avg(sp.best_score)) FROM public.student_progress sp WHERE sp.module_id = m.id AND sp.student_id = ANY (v_cuentas) AND sp.attempts > 0),
          'intentos', (SELECT round(avg(sp.attempts), 1) FROM public.student_progress sp WHERE sp.module_id = m.id AND sp.student_id = ANY (v_cuentas) AND sp.attempts > 0),
          'aciertos', (SELECT round(100.0 * count(*) FILTER (WHERE qa.was_correct) / nullif(count(*), 0)) FROM public.question_attempts qa WHERE qa.module_id = m.id AND qa.student_id = ANY (v_cuentas))
        ) ORDER BY m.order_index, m.created_at), '[]'::jsonb)
      FROM public.content_modules m WHERE m.classroom_id = v_clase AND m.is_active),
    'conceptos', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.aciertos, q.respuestas DESC), '[]'::jsonb) FROM (
      SELECT qa.concept_tag AS concepto, count(*) AS respuestas, round(100.0 * count(*) FILTER (WHERE qa.was_correct) / count(*)) AS aciertos
      FROM public.question_attempts qa WHERE qa.classroom_id = v_clase AND qa.student_id = ANY (v_cuentas) AND coalesce(btrim(qa.concept_tag), '') <> ''
      GROUP BY qa.concept_tag HAVING count(*) >= 5 ORDER BY 3, 2 DESC LIMIT 8) q));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_coordinacion(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_trazabilidad(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_coordinacion(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_trazabilidad(uuid) TO authenticated;
