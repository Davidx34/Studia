-- 135: SOI, reportes graficos. Definitivas por estudiante y asignatura de un periodo, segun el alcance de quien pregunta:
--   rector y secretaria ven todo; el coordinador, sus areas (escolar.coordina); el docente, SOLO sus asignaciones y los estudiantes de esos cursos.
--   Misma forma que escolar_consolidado (que sigue igual) y las mismas definitivas (escolar.definitivas_periodo).
-- Para deshacer: DROP FUNCTION public.escolar_reporte_notas(uuid, uuid).

CREATE OR REPLACE FUNCTION public.escolar_reporte_notas(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
  v_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria']);
  RETURN (
    WITH cursos AS (
      SELECT s.id, s.grupo_id, s.asignatura_id, sub.nombre, sub.orden FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      LEFT JOIN escolar.persona d ON d.id = s.docente_id
      WHERE v_todo OR d.usuario_id = (SELECT auth.uid()) OR escolar.coordina(p_institucion, s.asignatura_id)
    ), notas AS (
      SELECT d.estudiante_id, c.grupo_id, jsonb_object_agg(c.nombre, d.valor) AS notas
      FROM escolar.definitivas_periodo(p_periodo, ARRAY(SELECT id FROM cursos)) d JOIN cursos c ON c.id = d.asignacion_id
      GROUP BY d.estudiante_id, c.grupo_id
    )
    SELECT jsonb_build_object(
      'parcial', EXISTS (SELECT 1 FROM escolar.asignatura a WHERE a.institucion_id = p_institucion AND NOT EXISTS (SELECT 1 FROM cursos c2 WHERE c2.asignatura_id = a.id)),
      'asignaturas', (SELECT coalesce(jsonb_agg(x.nombre ORDER BY x.orden, x.nombre), '[]'::jsonb) FROM (SELECT DISTINCT nombre, orden FROM cursos) x),
      'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra, 'notas', coalesce(n.notas, '{}'::jsonb))
                        ORDER BY g.grado, g.letra, e.apellidos, e.nombres, e.id), '[]'::jsonb)
        FROM escolar.matricula m
        JOIN escolar.grupo g ON g.id = m.grupo_id AND g.anio_id = v_anio
        JOIN escolar.persona e ON e.id = m.estudiante_id
        LEFT JOIN notas n ON n.estudiante_id = e.id AND n.grupo_id = g.id
        WHERE m.estado = 'activa' AND g.id IN (SELECT grupo_id FROM cursos))));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_reporte_notas(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_reporte_notas(uuid, uuid) TO authenticated;
