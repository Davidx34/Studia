-- 137: SOI, reportes: asistencia (rango de fechas), recuperaciones (periodo) y observador (rango), con el mismo alcance que escolar_reporte_notas.
--   El observador lleva cifras y nombres de lo que cada cargo ya ve en su pantalla (sin relatos); secretaria no lo recibe.
-- Para deshacer: DROP FUNCTION public.escolar_reporte_complementos(uuid, uuid, date, date).

CREATE OR REPLACE FUNCTION public.escolar_reporte_complementos(p_institucion uuid, p_periodo uuid, p_desde date, p_hasta date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
  v_todo boolean;
  v_cursos uuid[];
  v_observa boolean;
  v_observa_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL OR p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde OR p_hasta - p_desde > 400 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria']);
  v_observa := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'docente']);
  v_observa_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']);
  v_cursos := ARRAY(
    SELECT s.id FROM escolar.asignacion s
    JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
    LEFT JOIN escolar.persona d ON d.id = s.docente_id
    WHERE v_todo OR d.usuario_id = (SELECT auth.uid()) OR escolar.coordina(p_institucion, s.asignatura_id));

  RETURN jsonb_build_object(
    'asistencia', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado, q.letra, q.nombre, q.asignatura), '[]'::jsonb) FROM (
      SELECT e.id AS estudiante, e.apellidos || ' ' || e.nombres AS nombre, g.grado, g.letra, sub.nombre AS asignatura,
        count(*) AS clases,
        count(*) FILTER (WHERE a.estado = 'falto') AS faltas,
        count(*) FILTER (WHERE a.estado = 'retardo') AS retardos,
        count(*) FILTER (WHERE a.estado = 'evasion') AS evasiones,
        count(*) FILTER (WHERE a.estado <> 'asistio' AND a.justificacion IS NOT NULL) AS justificadas
      FROM escolar.sesion_clase sc
      JOIN escolar.asignacion s ON s.id = sc.asignacion_id
      JOIN escolar.grupo g ON g.id = s.grupo_id
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      JOIN escolar.asistencia a ON a.sesion_id = sc.id
      JOIN escolar.persona e ON e.id = a.estudiante_id
      WHERE sc.asignacion_id = ANY (v_cursos) AND sc.fecha BETWEEN p_desde AND p_hasta
      GROUP BY e.id, e.apellidos, e.nombres, g.grado, g.letra, sub.nombre) q),
    'recuperaciones', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado, q.letra, q.nombre, q.asignatura), '[]'::jsonb) FROM (
      SELECT e.id AS estudiante, e.apellidos || ' ' || e.nombres AS nombre, g.grado, g.letra, sub.nombre AS asignatura, r.valor
      FROM escolar.recuperacion r
      JOIN escolar.asignacion s ON s.id = r.asignacion_id
      JOIN escolar.grupo g ON g.id = s.grupo_id
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      JOIN escolar.persona e ON e.id = r.estudiante_id
      WHERE r.periodo_id = p_periodo AND r.asignacion_id = ANY (v_cursos)) q),
    'observador', CASE WHEN NOT v_observa THEN NULL ELSE (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.fecha DESC), '[]'::jsonb) FROM (
      SELECT o.id AS caso, o.nivel, o.estado, (o.ocurrida_en AT TIME ZONE 'America/Bogota')::date AS fecha, e.id AS estudiante, e.apellidos || ' ' || e.nombres AS nombre, g.grado, g.letra,
        (SELECT coalesce(jsonb_agg(t.descripcion ORDER BY t.descripcion), '[]'::jsonb) FROM escolar.observacion_falta f JOIN escolar.tipo_falta t ON t.id = f.tipo_id WHERE f.observacion_id = o.id) AS faltas
      FROM escolar.observacion o
      JOIN escolar.observacion_estudiante oe ON oe.observacion_id = o.id
      JOIN escolar.persona e ON e.id = oe.estudiante_id
      JOIN escolar.matricula m ON m.estudiante_id = e.id
      JOIN escolar.grupo g ON g.id = m.grupo_id AND g.anio_id = v_anio
      WHERE o.institucion_id = p_institucion AND o.estado <> 'anulada' AND (o.ocurrida_en AT TIME ZONE 'America/Bogota')::date BETWEEN p_desde AND p_hasta
        AND (v_observa_todo OR (escolar.puede_ver_observacion(o.id) AND escolar.da_clase_a(p_institucion, e.id)))
      ORDER BY o.ocurrida_en DESC
      LIMIT 2000) q) END);
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_reporte_complementos(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_reporte_complementos(uuid, uuid, date, date) TO authenticated;
