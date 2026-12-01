-- 107: control academico — niveles de desempeño por colegio, historial por casilla y resumen para reportes.
-- Aditiva sobre la 106: una tabla nueva y funciones nuevas; no cambia las existentes.
-- Para deshacer: DROP FUNCTION public.escolar_niveles(uuid), public.escolar_historial(uuid, uuid), public.escolar_resumen(uuid, uuid);
--   DROP TABLE escolar.nivel_desempeno;

-- Cada colegio define sus niveles: nombre, sigla y desde que nota empiezan (el primero, desde la minima de la escala).
CREATE TABLE IF NOT EXISTS escolar.nivel_desempeno (
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  orden          smallint NOT NULL CHECK (orden BETWEEN 1 AND 6),
  nombre         text NOT NULL,
  sigla          text NOT NULL CHECK (length(sigla) BETWEEN 1 AND 4),
  desde          smallint NOT NULL CHECK (desde BETWEEN 0 AND 100),
  PRIMARY KEY (institucion_id, orden),
  UNIQUE (institucion_id, desde)
);
ALTER TABLE escolar.nivel_desempeno ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON escolar.nivel_desempeno FROM PUBLIC, anon, authenticated;

INSERT INTO escolar.nivel_desempeno (institucion_id, orden, nombre, sigla, desde)
SELECT i.id, n.orden, n.nombre, n.sigla, CASE n.orden WHEN 1 THEN i.escala_min WHEN 2 THEN i.nota_aprobacion ELSE n.desde END
FROM escolar.institucion i
CROSS JOIN (VALUES (1, 'Bajo', 'DB', 1), (2, 'Básico', 'DBs', 60), (3, 'Alto', 'DA', 80), (4, 'Superior', 'DS', 90)) AS n(orden, nombre, sigla, desde)
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.escolar_niveles(p_institucion uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('nombre', n.nombre, 'sigla', n.sigla, 'desde', n.desde) ORDER BY n.desde), '[]'::jsonb)
  FROM escolar.nivel_desempeno n
  WHERE n.institucion_id = p_institucion
    AND EXISTS (SELECT 1 FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = (SELECT auth.uid()))
$f$;

CREATE OR REPLACE FUNCTION public.escolar_historial(p_actividad uuid, p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_asignacion uuid;
BEGIN
  SELECT a.asignacion_id INTO v_asignacion FROM escolar.actividad a WHERE a.id = p_actividad;
  IF v_asignacion IS NULL OR NOT EXISTS (SELECT 1 FROM escolar.permiso_asignacion(v_asignacion) p WHERE p.puede_ver) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'actual', (SELECT jsonb_build_object('valor', n.valor, 'en', n.actualizado_en, 'quien', (SELECT pr.full_name FROM public.profiles pr WHERE pr.id = n.actualizado_por))
               FROM escolar.nota n WHERE n.actividad_id = p_actividad AND n.estudiante_id = p_estudiante),
    'cambios', (SELECT coalesce(jsonb_agg(jsonb_build_object('anterior', h.anterior, 'nuevo', h.nuevo, 'en', h.en,
                  'quien', (SELECT pr.full_name FROM public.profiles pr WHERE pr.id = h.usuario_id)) ORDER BY h.id DESC), '[]'::jsonb)
                FROM escolar.nota_historial h WHERE h.actividad_id = p_actividad AND h.estudiante_id = p_estudiante)
  );
END
$f$;

-- Resumen del periodo por curso y asignatura. La definitiva se calcula igual que en la planilla (src/lib/academico/notas.ts):
-- promedio por componente, ponderado por los componentes con nota, redondeado una sola vez.
-- Rector, coordinador y secretaria ven todo el colegio; un docente, solo sus cursos.
CREATE OR REPLACE FUNCTION public.escolar_resumen(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
  v_anio uuid;
BEGIN
  SELECT bool_or(m.rol IN ('rector', 'coordinador', 'secretaria')) INTO v_todo
  FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = (SELECT auth.uid());
  IF v_todo IS NULL THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id
  WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH cursos AS (
      SELECT s.id, s.grupo_id, g.grado, g.letra, sub.nombre AS asignatura, sub.orden
      FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      LEFT JOIN escolar.persona d ON d.id = s.docente_id
      WHERE v_todo OR d.usuario_id = (SELECT auth.uid())
    ), matriculados AS (
      SELECT c.id AS asignacion_id, m.estudiante_id FROM cursos c JOIN escolar.matricula m ON m.grupo_id = c.grupo_id AND m.estado = 'activa'
    ), actividades AS (
      SELECT a.id, a.asignacion_id, a.componente_id FROM escolar.actividad a JOIN cursos c ON c.id = a.asignacion_id
      WHERE a.periodo_id = p_periodo AND a.anulada_en IS NULL
    ), por_componente AS (
      SELECT a.asignacion_id, n.estudiante_id, a.componente_id, avg(n.valor::numeric) AS promedio, count(n.valor) AS puestas
      FROM actividades a
      JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
      JOIN matriculados m ON m.asignacion_id = a.asignacion_id AND m.estudiante_id = n.estudiante_id
      GROUP BY a.asignacion_id, n.estudiante_id, a.componente_id
    ), definitivas AS (
      SELECT p.asignacion_id, p.estudiante_id, round(sum(p.promedio * k.peso) / sum(k.peso)) AS valor, sum(p.puestas) AS puestas
      FROM por_componente p JOIN escolar.componente k ON k.id = p.componente_id
      GROUP BY p.asignacion_id, p.estudiante_id
    ), cortes AS (
      SELECT array_agg(n.desde::numeric ORDER BY n.desde) AS desde FROM escolar.nivel_desempeno n WHERE n.institucion_id = p_institucion
    ), niveladas AS (
      -- width_bucket devuelve cuantos cortes quedan en o por debajo de la nota: su nivel.
      SELECT d.*, width_bucket(d.valor, k.desde) AS nivel FROM definitivas d CROSS JOIN cortes k
    ), agregadas AS (
      -- Un solo recorrido: agrupar por curso, no buscar curso por curso.
      SELECT x.asignacion_id, count(*) AS con_nota, sum(x.valor) AS suma, sum(x.puestas) AS puestas,
             jsonb_build_array(count(*) FILTER (WHERE x.nivel = 1), count(*) FILTER (WHERE x.nivel = 2), count(*) FILTER (WHERE x.nivel = 3),
                               count(*) FILTER (WHERE x.nivel = 4), count(*) FILTER (WHERE x.nivel = 5), count(*) FILTER (WHERE x.nivel = 6)) AS niveles
      FROM niveladas x GROUP BY x.asignacion_id
    ), por_matricula AS (
      SELECT m.asignacion_id, count(*) AS n FROM matriculados m GROUP BY m.asignacion_id
    ), por_actividad AS (
      SELECT a.asignacion_id, count(*) AS n FROM actividades a GROUP BY a.asignacion_id
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'asignacion', c.id, 'grado', c.grado, 'letra', c.letra, 'asignatura', c.asignatura,
      'estudiantes', coalesce(e.n, 0),
      'con_nota', coalesce(r.con_nota, 0), 'suma', coalesce(r.suma, 0), 'niveles', coalesce(r.niveles, '[]'::jsonb),
      'esperadas', coalesce(t.n, 0) * coalesce(e.n, 0),
      'puestas', coalesce(r.puestas, 0)
    ) ORDER BY c.grado, c.letra, c.orden), '[]'::jsonb)
    FROM cursos c
    LEFT JOIN agregadas r ON r.asignacion_id = c.id
    LEFT JOIN por_matricula e ON e.asignacion_id = c.id
    LEFT JOIN por_actividad t ON t.asignacion_id = c.id
  );
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_niveles(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_historial(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_resumen(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_niveles(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_historial(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_resumen(uuid, uuid) TO authenticated;

-- Estadisticas al dia: tras la carga inicial el planificador creia que las tablas tenian una o dos filas y el resumen tardaba mas de 8 s (con ellas, ~0,1 s).
-- Repetir despues de cualquier carga masiva.
ANALYZE escolar.institucion, escolar.anio_lectivo, escolar.periodo, escolar.componente, escolar.persona, escolar.membresia, escolar.grupo, escolar.matricula, escolar.asignatura, escolar.asignacion, escolar.actividad, escolar.nota, escolar.nota_historial, escolar.nivel_desempeno;
