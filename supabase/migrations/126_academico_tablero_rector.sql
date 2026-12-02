-- 126: control academico — tablero del rector. Sobre 106-125. Solo lectura y solo cifras agregadas (ningun nombre).
--   Lo ve rectoria, o un coordinador sin restriccion de area.
--   Las prioridades se calculan en la pantalla a partir de estas cifras, para poder ajustar los umbrales sin migrar.
-- Para deshacer: DROP FUNCTION public.escolar_tablero(uuid, uuid).

CREATE OR REPLACE FUNCTION public.escolar_tablero(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
  v_num smallint;
  v_apr smallint;
  v_max smallint;
  v_ids uuid[];
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  IF NOT escolar.gestiona_areas(p_institucion) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.anio_id, p.numero INTO v_anio, v_num FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion AND al.activo;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT i.nota_aprobacion, i.max_reprobadas INTO v_apr, v_max FROM escolar.institucion i WHERE i.id = p_institucion;
  SELECT coalesce(array_agg(s.id), ARRAY[]::uuid[]) INTO v_ids FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id WHERE g.anio_id = v_anio;
  RETURN (
    WITH def AS (
      SELECT p.numero, d.asignacion_id, d.estudiante_id, d.valor
      FROM escolar.periodo p CROSS JOIN LATERAL escolar.definitivas_periodo(p.id, v_ids) d
      WHERE p.anio_id = v_anio AND p.numero <= v_num
    ), info AS (
      SELECT s.id, s.docente_id, g.grado, coalesce(sub.area, sub.nombre) AS area
      FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE s.id = ANY (v_ids)
    ), porest AS (
      SELECT d.numero, d.estudiante_id, i.grado, count(*) FILTER (WHERE d.valor < v_apr) AS reprobadas, avg(d.valor) AS promedio
      FROM def d JOIN info i ON i.id = d.asignacion_id GROUP BY d.numero, d.estudiante_id, i.grado
    ), mat AS (
      SELECT m.estado, m.estudiante_id FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id WHERE g.anio_id = v_anio
    ), asis AS (
      SELECT CASE WHEN sc.fecha > v_hoy - 30 THEN 'actual' ELSE 'anterior' END AS tramo, a.estado, a.justificacion
      FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id WHERE sc.asignacion_id = ANY (v_ids) AND sc.fecha > v_hoy - 60 AND sc.fecha <= v_hoy
    )
    SELECT jsonb_build_object(
      'matricula', jsonb_build_object('activos', (SELECT count(*) FROM mat WHERE estado = 'activa'), 'retirados', (SELECT count(*) FROM mat WHERE estado = 'retirada')),
      'tendencia', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.numero), '[]'::jsonb) FROM (
        SELECT e.numero, round(avg(e.promedio)) AS promedio, count(*) AS estudiantes, count(*) FILTER (WHERE e.reprobadas > 0) AS con_reprobadas, count(*) FILTER (WHERE e.reprobadas > v_max) AS en_riesgo
        FROM porest e GROUP BY e.numero) q),
      'grados', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado), '[]'::jsonb) FROM (
        SELECT e.grado, round(avg(e.promedio)) AS promedio, count(*) AS estudiantes, count(*) FILTER (WHERE e.reprobadas > v_max) AS en_riesgo FROM porest e WHERE e.numero = v_num GROUP BY e.grado) q),
      'areas', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.reprobacion DESC, q.area), '[]'::jsonb) FROM (
        SELECT i.area, round(avg(d.valor)) AS promedio, round(100.0 * count(*) FILTER (WHERE d.valor < v_apr) / count(*)) AS reprobacion FROM def d JOIN info i ON i.id = d.asignacion_id WHERE d.numero = v_num GROUP BY i.area) q),
      'asistencia', (SELECT coalesce(jsonb_object_agg(q.tramo, jsonb_build_object('registros', q.registros, 'presentes', q.presentes, 'sin_justificar', q.sin_justificar)), '{}'::jsonb) FROM (
        SELECT a.tramo, count(*) AS registros, count(*) FILTER (WHERE a.estado IN ('asistio', 'retardo')) AS presentes, count(*) FILTER (WHERE a.estado <> 'asistio' AND a.justificacion IS NULL) AS sin_justificar FROM asis a GROUP BY a.tramo) q),
      'convivencia', (SELECT coalesce(jsonb_object_agg(q.nivel, q.n), '{}'::jsonb) FROM (
        SELECT o.nivel::text AS nivel, count(*) AS n FROM escolar.observacion o WHERE o.institucion_id = p_institucion AND o.creada_en > now() - interval '60 days' GROUP BY o.nivel) q),
      'registro', jsonb_build_object(
        'cursos', (SELECT count(*) FROM info),
        'sin_docente', (SELECT count(*) FROM info WHERE docente_id IS NULL),
        'sin_notas', (SELECT count(*) FROM info i WHERE NOT EXISTS (SELECT 1 FROM def d WHERE d.numero = v_num AND d.asignacion_id = i.id)),
        'sin_asistencia', (SELECT count(*) FROM info i WHERE NOT EXISTS (SELECT 1 FROM escolar.sesion_clase sc WHERE sc.asignacion_id = i.id AND sc.fecha > v_hoy - 14))),
      'aprendizaje', jsonb_build_object(
        'cursos_conectados', (SELECT count(*) FROM escolar.asignacion s WHERE s.id = ANY (v_ids) AND s.classroom_id IS NOT NULL),
        'con_cuenta', (SELECT count(*) FROM mat m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.estado = 'activa' AND e.usuario_id IS NOT NULL)),
      'pendientes', public.escolar_pendientes(p_institucion)));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_tablero(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_tablero(uuid, uuid) TO authenticated;
