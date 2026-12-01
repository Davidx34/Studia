-- 112: control academico — las definitivas se congelan al cerrar el periodo, y consolidado del colegio para reportes. Sobre 106-111.
-- Al cerrar un periodo se guarda la definitiva de cada estudiante y asignatura, con la nota de aprobacion y el maximo de recuperacion de ese momento:
-- cambiar despues porcentajes o reglas ya no mueve un periodo cerrado. Una recuperacion posterior sigue contando, con las reglas congeladas.
-- Reabrir el periodo borra lo congelado (es un dato derivado de las notas) y se vuelve a calcular al cerrar.
-- Para deshacer: DROP TRIGGER trg_congelar ON escolar.periodo; DROP FUNCTION escolar.al_cerrar_periodo(), public.escolar_consolidado(uuid, uuid); restaurar escolar_resumen,
--   escolar.definitivas_grupo (111) y escolar_recuperaciones (111); DROP FUNCTION escolar.definitivas_periodo(uuid, uuid[]), escolar.definitivas_vivas(uuid, uuid[]); DROP TABLE escolar.definitiva_congelada.

CREATE TABLE IF NOT EXISTS escolar.definitiva_congelada (
  periodo_id uuid NOT NULL REFERENCES escolar.periodo(id) ON DELETE CASCADE,
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  base numeric(5,0) NOT NULL,
  puestas integer NOT NULL,
  aprobacion smallint NOT NULL,
  maxima smallint NOT NULL,
  congelada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (periodo_id, asignacion_id, estudiante_id)
);
ALTER TABLE escolar.definitiva_congelada ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON escolar.definitiva_congelada FROM PUBLIC, anon, authenticated;

-- La cuenta desde las notas (la misma de la planilla: promedio por componente, ponderado, redondeado una vez).
CREATE OR REPLACE FUNCTION escolar.definitivas_vivas(p_periodo uuid, p_asignaciones uuid[])
RETURNS TABLE (asignacion_id uuid, estudiante_id uuid, base numeric, puestas integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT c.asignacion_id, c.estudiante_id, round(sum(c.promedio * k.peso) / sum(k.peso)), sum(c.puestas)::integer
  FROM (
    SELECT a.asignacion_id, n.estudiante_id, a.componente_id, avg(n.valor::numeric) AS promedio, count(*) AS puestas
    FROM escolar.actividad a
    JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
    WHERE a.asignacion_id = ANY (p_asignaciones) AND a.periodo_id = p_periodo AND a.anulada_en IS NULL
    GROUP BY a.asignacion_id, n.estudiante_id, a.componente_id
  ) c
  JOIN escolar.componente k ON k.id = c.componente_id
  GROUP BY c.asignacion_id, c.estudiante_id
$f$;

-- La definitiva que vale: congelada si el periodo esta cerrado, calculada si no; en ambos casos con su recuperacion.
CREATE OR REPLACE FUNCTION escolar.definitivas_periodo(p_periodo uuid, p_asignaciones uuid[])
RETURNS TABLE (asignacion_id uuid, estudiante_id uuid, base numeric, valor numeric, puestas integer)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  WITH p AS (
    SELECT x.cerrado, i.nota_aprobacion, i.recuperacion_maxima
    FROM escolar.periodo x JOIN escolar.anio_lectivo al ON al.id = x.anio_id JOIN escolar.institucion i ON i.id = al.institucion_id
    WHERE x.id = p_periodo
  ), d AS (
    SELECT f.asignacion_id, f.estudiante_id, f.base, f.puestas, f.aprobacion, f.maxima
    FROM escolar.definitiva_congelada f, p WHERE p.cerrado AND f.periodo_id = p_periodo AND f.asignacion_id = ANY (p_asignaciones)
    UNION ALL
    SELECT v.asignacion_id, v.estudiante_id, v.base, v.puestas, p.nota_aprobacion, p.recuperacion_maxima
    FROM p, escolar.definitivas_vivas(p_periodo, p_asignaciones) v WHERE NOT p.cerrado
  )
  SELECT d.asignacion_id, d.estudiante_id, d.base, escolar.efectiva(d.base, r.valor, d.aprobacion, d.maxima), d.puestas
  FROM d
  LEFT JOIN escolar.recuperacion r ON r.periodo_id = p_periodo AND r.asignacion_id = d.asignacion_id AND r.estudiante_id = d.estudiante_id
$f$;

CREATE OR REPLACE FUNCTION escolar.al_cerrar_periodo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  DELETE FROM escolar.definitiva_congelada f WHERE f.periodo_id = NEW.id;
  IF NEW.cerrado THEN
    INSERT INTO escolar.definitiva_congelada (periodo_id, asignacion_id, estudiante_id, base, puestas, aprobacion, maxima)
    SELECT NEW.id, v.asignacion_id, v.estudiante_id, v.base, v.puestas, i.nota_aprobacion, i.recuperacion_maxima
    FROM escolar.anio_lectivo al
    JOIN escolar.institucion i ON i.id = al.institucion_id
    CROSS JOIN LATERAL escolar.definitivas_vivas(NEW.id, ARRAY(SELECT s.id FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id WHERE g.anio_id = al.id)) v
    WHERE al.id = NEW.anio_id;
  END IF;
  RETURN NEW;
END
$f$;
DROP TRIGGER IF EXISTS trg_congelar ON escolar.periodo;
CREATE TRIGGER trg_congelar AFTER UPDATE OF cerrado ON escolar.periodo FOR EACH ROW WHEN (OLD.cerrado IS DISTINCT FROM NEW.cerrado) EXECUTE FUNCTION escolar.al_cerrar_periodo();

-- Los periodos que ya estaban cerrados se congelan ahora, con las reglas actuales.
INSERT INTO escolar.definitiva_congelada (periodo_id, asignacion_id, estudiante_id, base, puestas, aprobacion, maxima)
SELECT p.id, v.asignacion_id, v.estudiante_id, v.base, v.puestas, i.nota_aprobacion, i.recuperacion_maxima
FROM escolar.periodo p
JOIN escolar.anio_lectivo al ON al.id = p.anio_id
JOIN escolar.institucion i ON i.id = al.institucion_id
CROSS JOIN LATERAL escolar.definitivas_vivas(p.id, ARRAY(SELECT s.id FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id WHERE g.anio_id = al.id)) v
WHERE p.cerrado
ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION escolar.definitivas_grupo(p_grupo uuid)
RETURNS TABLE (asignacion_id uuid, periodo_id uuid, estudiante_id uuid, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT d.asignacion_id, p.id, d.estudiante_id, d.valor
  FROM escolar.grupo g
  JOIN escolar.periodo p ON p.anio_id = g.anio_id
  CROSS JOIN LATERAL escolar.definitivas_periodo(p.id, ARRAY(SELECT s.id FROM escolar.asignacion s WHERE s.grupo_id = g.id)) d
  WHERE g.id = p_grupo
$f$;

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
    ), definitivas AS (
      SELECT d.asignacion_id, d.valor, d.puestas
      FROM escolar.definitivas_periodo(p_periodo, ARRAY(SELECT c.id FROM cursos c)) d
      JOIN matriculados m ON m.asignacion_id = d.asignacion_id AND m.estudiante_id = d.estudiante_id
    ), cortes AS (
      SELECT array_agg(n.desde::numeric ORDER BY n.desde) AS desde FROM escolar.nivel_desempeno n WHERE n.institucion_id = p_institucion
    ), niveladas AS (
      SELECT d.*, width_bucket(d.valor, k.desde) AS nivel FROM definitivas d CROSS JOIN cortes k
    ), agregadas AS (
      SELECT x.asignacion_id, count(*) AS con_nota, sum(x.valor) AS suma, sum(x.puestas) AS puestas,
             jsonb_build_array(count(*) FILTER (WHERE x.nivel = 1), count(*) FILTER (WHERE x.nivel = 2), count(*) FILTER (WHERE x.nivel = 3),
                               count(*) FILTER (WHERE x.nivel = 4), count(*) FILTER (WHERE x.nivel = 5), count(*) FILTER (WHERE x.nivel = 6)) AS niveles
      FROM niveladas x GROUP BY x.asignacion_id
    ), por_matricula AS (
      SELECT m.asignacion_id, count(*) AS n FROM matriculados m GROUP BY m.asignacion_id
    ), por_actividad AS (
      SELECT a.asignacion_id, count(*) AS n FROM escolar.actividad a JOIN cursos c ON c.id = a.asignacion_id
      WHERE a.periodo_id = p_periodo AND a.anulada_en IS NULL GROUP BY a.asignacion_id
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

CREATE OR REPLACE FUNCTION public.escolar_recuperaciones(p_asignacion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  p record;
  v_maxima smallint;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT x.cerrado, x.registro_desde, x.registro_hasta INTO p FROM escolar.periodo x WHERE x.id = p_periodo AND x.anio_id = v.anio_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  SELECT x.recuperacion_maxima INTO v_maxima FROM escolar.institucion x WHERE x.id = v.institucion_id;
  RETURN jsonb_build_object(
    'puede_editar', v.puede_editar,
    'maxima', v_maxima,
    'desde', p.registro_desde, 'hasta', p.registro_hasta, 'cerrado', p.cerrado,
    'fuera_de_plazo', NOT escolar.tiene_rol(v.institucion_id, ARRAY['coordinador'])
      AND ((p.registro_desde IS NOT NULL AND v_hoy < p.registro_desde) OR (p.registro_hasta IS NOT NULL AND v_hoy > p.registro_hasta)),
    'estudiantes', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'definitiva', d.base, 'final', d.valor, 'recuperacion', r.valor, 'nota', coalesce(r.nota, ''))
               ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id
      LEFT JOIN escolar.definitivas_periodo(p_periodo, ARRAY[p_asignacion]) d ON d.estudiante_id = e.id
      LEFT JOIN escolar.recuperacion r ON r.asignacion_id = p_asignacion AND r.periodo_id = p_periodo AND r.estudiante_id = e.id
      WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'));
END
$f$;

-- Una fila por estudiante con sus definitivas del periodo: consolidado, puestos y reprobacion se calculan de aqui.
CREATE OR REPLACE FUNCTION public.escolar_consolidado(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH cursos AS (
      SELECT s.id, s.grupo_id, sub.nombre, sub.orden FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
    ), notas AS (
      SELECT d.estudiante_id, c.grupo_id, jsonb_object_agg(c.nombre, d.valor) AS notas
      FROM escolar.definitivas_periodo(p_periodo, ARRAY(SELECT id FROM cursos)) d JOIN cursos c ON c.id = d.asignacion_id
      GROUP BY d.estudiante_id, c.grupo_id
    )
    SELECT jsonb_build_object(
      'asignaturas', (SELECT jsonb_agg(x.nombre ORDER BY x.orden, x.nombre) FROM (SELECT DISTINCT nombre, orden FROM cursos) x),
      'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra, 'notas', coalesce(n.notas, '{}'::jsonb))
                        ORDER BY g.grado, g.letra, e.apellidos, e.nombres, e.id), '[]'::jsonb)
        FROM escolar.matricula m
        JOIN escolar.grupo g ON g.id = m.grupo_id AND g.anio_id = v_anio
        JOIN escolar.persona e ON e.id = m.estudiante_id
        LEFT JOIN notas n ON n.estudiante_id = e.id AND n.grupo_id = g.id
        WHERE m.estado = 'activa')));
END
$f$;

REVOKE ALL ON FUNCTION escolar.definitivas_vivas(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.definitivas_periodo(uuid, uuid[]) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.al_cerrar_periodo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.escolar_consolidado(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_consolidado(uuid, uuid) TO authenticated;
ANALYZE escolar.definitiva_congelada;
