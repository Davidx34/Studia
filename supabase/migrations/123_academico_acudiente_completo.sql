-- 123: control academico — el acudiente ve lo que faltaba de su acudido. Sobre 106-122.
--   Notas parciales del periodo abierto (con sus actividades), horario, docentes y el avance en la app de aprendizaje.
--   Aprendizaje: solo las clases de Stud.ia del colegio (las vinculadas a un curso del estudiante, o de un docente que pertenece al colegio) y solo si la ficha
--   del estudiante tiene su cuenta vinculada. Las clases ajenas al colegio no se muestran.
--   Nunca: observador, psicorientacion, ajustes de inclusion ni datos de otros estudiantes.
-- Para deshacer: DROP FUNCTION public.escolar_familia_detalle(uuid).

CREATE OR REPLACE FUNCTION public.escolar_familia_detalle(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
  v_grupo uuid;
  v_anio uuid;
  v_cuenta uuid;
  v_apr smallint;
BEGIN
  IF NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT e.institucion_id, e.usuario_id INTO v_inst, v_cuenta FROM escolar.persona e WHERE e.id = p_estudiante;
  SELECT g.id, g.anio_id INTO v_grupo, v_anio FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
    WHERE m.estudiante_id = p_estudiante AND m.estado = 'activa' LIMIT 1;
  SELECT i.nota_aprobacion INTO v_apr FROM escolar.institucion i WHERE i.id = v_inst;
  RETURN jsonb_build_object(
    'en_curso', (SELECT coalesce(jsonb_agg(q.fila ORDER BY q.numero), '[]'::jsonb) FROM (
      SELECT p.numero, jsonb_build_object('numero', p.numero, 'nombre', p.nombre, 'materias', (
          SELECT coalesce(jsonb_agg(jsonb_build_object('asignatura', sub.nombre, 'valor', d.valor, 'aprobada', d.valor >= v_apr,
              'actividades', (SELECT coalesce(jsonb_agg(jsonb_build_object('nombre', a.nombre, 'componente', c.nombre, 'valor', n.valor) ORDER BY a.creada_en), '[]'::jsonb)
                              FROM escolar.actividad a LEFT JOIN escolar.componente c ON c.id = a.componente_id LEFT JOIN escolar.nota n ON n.actividad_id = a.id AND n.estudiante_id = p_estudiante
                              WHERE a.asignacion_id = s.id AND a.periodo_id = p.id AND a.anulada_en IS NULL)) ORDER BY sub.orden, sub.nombre), '[]'::jsonb)
          FROM escolar.asignacion s JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
          CROSS JOIN LATERAL (SELECT x.valor FROM escolar.definitivas_periodo(p.id, ARRAY[s.id]) x WHERE x.estudiante_id = p_estudiante) d
          WHERE s.grupo_id = v_grupo)) AS fila
      FROM escolar.periodo p WHERE p.anio_id = v_anio AND NOT p.cerrado) q WHERE jsonb_array_length(q.fila->'materias') > 0),
    'docentes', (SELECT coalesce(jsonb_agg(jsonb_build_object('asignatura', sub.nombre, 'docente', nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), '')) ORDER BY sub.orden, sub.nombre), '[]'::jsonb)
      FROM escolar.asignacion s JOIN escolar.asignatura sub ON sub.id = s.asignatura_id LEFT JOIN escolar.persona d ON d.id = s.docente_id WHERE s.grupo_id = v_grupo),
    'horario', (SELECT coalesce(jsonb_agg(jsonb_build_object('dia', h.dia, 'hora', h.hora, 'asignatura', sub.nombre) ORDER BY h.dia, h.hora), '[]'::jsonb)
      FROM escolar.horario h JOIN escolar.asignacion s ON s.id = h.asignacion_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE h.grupo_id = v_grupo),
    'cuenta_vinculada', v_cuenta IS NOT NULL,
    'clases', CASE WHEN v_cuenta IS NULL THEN '[]'::jsonb ELSE (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'nombre', cl.name,
          'asignatura', (SELECT sub.nombre FROM escolar.asignacion s JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE s.grupo_id = v_grupo AND s.classroom_id = cl.id LIMIT 1),
          'docente', (SELECT pr.full_name FROM public.profiles pr WHERE pr.id = cl.teacher_id),
          'modulos', (SELECT coalesce(jsonb_agg(jsonb_build_object('titulo', cm.title, 'puntaje', CASE WHEN sp.attempts > 0 THEN sp.best_score END, 'completado', coalesce(sp.status = 'completed', false)) ORDER BY cm.order_index, cm.created_at), '[]'::jsonb)
                      FROM public.content_modules cm LEFT JOIN public.student_progress sp ON sp.module_id = cm.id AND sp.student_id = v_cuenta WHERE cm.classroom_id = cl.id AND cm.is_active),
          'ultima', (SELECT max(sp.last_attempt_at) FROM public.student_progress sp JOIN public.content_modules cm ON cm.id = sp.module_id AND cm.classroom_id = cl.id WHERE sp.student_id = v_cuenta)
        ) ORDER BY cl.name), '[]'::jsonb)
      FROM public.classrooms cl
      WHERE cl.is_active AND EXISTS (SELECT 1 FROM public.class_enrollments ce WHERE ce.classroom_id = cl.id AND ce.student_id = v_cuenta)
        AND (EXISTS (SELECT 1 FROM escolar.asignacion s WHERE s.grupo_id = v_grupo AND s.classroom_id = cl.id)
             OR EXISTS (SELECT 1 FROM escolar.membresia mb WHERE mb.institucion_id = v_inst AND mb.usuario_id = cl.teacher_id))) END);
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_familia_detalle(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_familia_detalle(uuid) TO authenticated;
