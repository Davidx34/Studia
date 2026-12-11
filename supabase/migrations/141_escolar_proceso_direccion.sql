-- 141: SOI, el proceso de aprendizaje visto desde rectoria y coordinacion (sobre 117, 120 y 140).
--   Todo el anio activo: por estudiante y curso, sus cifras de practica y la nota del periodo; temas por grado y asignatura; actividad semanal.
--   Solo rectoria y coordinacion. Un coordinador con areas asignadas ve solo las de sus areas. No devuelve datos de docentes.
--   Solo lectura. No sale de la base ningun dato hacia servicios de IA.
-- Para deshacer: DROP FUNCTION public.escolar_proceso_direccion(uuid, uuid).

CREATE OR REPLACE FUNCTION public.escolar_proceso_direccion(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_rector boolean := escolar.tiene_rol(p_institucion, ARRAY['rector']);
  v_corte numeric;
BEGIN
  IF NOT (v_rector OR escolar.tiene_rol(p_institucion, ARRAY['coordinador'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT i.nota_aprobacion INTO v_corte FROM escolar.institucion i WHERE i.id = p_institucion;
  RETURN (
    WITH cursos AS (
      SELECT s.id, s.classroom_id, g.id AS grupo_id, g.grado, g.letra, sub.nombre AS asignatura, coalesce(sub.area, sub.nombre) AS area
      FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id
      JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      WHERE v_rector OR escolar.coordina(p_institucion, sub.id)
    ), mat AS (
      SELECT c.id AS curso, e.id AS estudiante, e.usuario_id, e.apellidos || ' ' || e.nombres AS nombre, c.classroom_id
      FROM cursos c JOIN escolar.matricula m ON m.grupo_id = c.grupo_id AND m.estado = 'activa' JOIN escolar.persona e ON e.id = m.estudiante_id
    ), a AS (
      SELECT m.curso, m.estudiante, q.question_id, coalesce(nullif(q.concept_tag, ''), 'sin_tema') AS tema, q.was_correct, q.attempted_at, q.id AS intento
      FROM mat m JOIN public.question_attempts q ON q.student_id = m.usuario_id AND q.classroom_id = m.classroom_id
    ), p AS (
      SELECT a.curso, a.estudiante, a.question_id, min(a.tema) AS tema,
        (array_agg(a.was_correct ORDER BY a.attempted_at, a.intento))[1] AS primero,
        (array_agg(a.was_correct ORDER BY a.attempted_at DESC, a.intento DESC))[1] AS ultimo,
        count(*) FILTER (WHERE NOT a.was_correct) AS fallos
      FROM a GROUP BY a.curso, a.estudiante, a.question_id
    ), r AS (
      SELECT p.curso, p.estudiante, count(*) AS n, count(*) FILTER (WHERE p.primero) AS primero, count(*) FILTER (WHERE p.ultimo) AS ultimo,
             count(*) FILTER (WHERE p.fallos >= 2 AND NOT p.ultimo) AS repetidos
      FROM p GROUP BY p.curso, p.estudiante
    ), d AS (
      SELECT a.curso, a.estudiante, count(DISTINCT (a.attempted_at AT TIME ZONE 'America/Bogota')::date) AS dias
      FROM a WHERE a.attempted_at > now() - interval '56 days' GROUP BY a.curso, a.estudiante
    ), notas AS (
      SELECT x.asignacion_id AS curso, x.estudiante_id AS estudiante, round(x.valor) AS valor
      FROM (SELECT DISTINCT grupo_id FROM cursos) g CROSS JOIN LATERAL escolar.definitivas_grupo(g.grupo_id) x
      WHERE x.periodo_id = p_periodo
    ), te AS (
      -- Por estudiante y tema; solo cuenta con 3 preguntas o mas.
      SELECT c.grado, c.asignatura, c.area, p.tema, p.estudiante, count(*) AS n, count(*) FILTER (WHERE p.primero) AS primero, count(*) FILTER (WHERE p.ultimo) AS ultimo
      FROM p JOIN cursos c ON c.id = p.curso GROUP BY c.grado, c.asignatura, c.area, p.tema, p.estudiante HAVING count(*) >= 3
    ), nombres AS (
      SELECT DISTINCT c.grado, c.asignatura, k.tag, k.label FROM cursos c JOIN public.classroom_concepts k ON k.classroom_id = c.classroom_id
    ), cur AS (
      SELECT c.*, (row_number() OVER (ORDER BY c.grado, c.letra, c.asignatura, c.id) - 1)::int AS i FROM cursos c
    ), est AS (
      SELECT x.estudiante, x.nombre, (row_number() OVER (ORDER BY x.nombre, x.estudiante) - 1)::int AS i FROM (SELECT DISTINCT estudiante, nombre FROM mat) x
    )
    SELECT jsonb_build_object(
      'cursos', (SELECT coalesce(jsonb_agg(jsonb_build_object('grado', c.grado, 'letra', c.letra, 'asignatura', c.asignatura, 'area', c.area, 'vinculada', c.classroom_id IS NOT NULL) ORDER BY c.i), '[]'::jsonb) FROM cur c),
      'estudiantes', (SELECT coalesce(jsonb_agg(e.nombre ORDER BY e.i), '[]'::jsonb) FROM est e),
      -- [curso, estudiante, preguntas, al primer intento, al ultimo, repetidas, dias, nota]
      'filas', (SELECT coalesce(jsonb_agg(jsonb_build_array(c.i, e.i, coalesce(r.n, 0), coalesce(r.primero, 0), coalesce(r.ultimo, 0), coalesce(r.repetidos, 0), coalesce(d.dias, 0), n.valor)), '[]'::jsonb)
        FROM mat m JOIN cur c ON c.id = m.curso JOIN est e ON e.estudiante = m.estudiante
        LEFT JOIN r ON r.curso = m.curso AND r.estudiante = m.estudiante
        LEFT JOIN d ON d.curso = m.curso AND d.estudiante = m.estudiante
        LEFT JOIN notas n ON n.curso = m.curso AND n.estudiante = m.estudiante),
      'temas', (SELECT coalesce(jsonb_agg(to_jsonb(q)), '[]'::jsonb) FROM (
        SELECT t.grado, t.asignatura, t.area, coalesce((SELECT min(k.label) FROM nombres k WHERE k.grado = t.grado AND k.asignatura = t.asignatura AND k.tag = t.tema), replace(t.tema, '_', ' ')) AS nombre,
               count(*) AS estudiantes, round(100.0 * sum(t.primero) / sum(t.n)) AS inicial, round(100.0 * sum(t.ultimo) / sum(t.n)) AS dominio,
               count(*) FILTER (WHERE 100.0 * t.ultimo / t.n < v_corte) AS bajo
        FROM te t GROUP BY t.grado, t.asignatura, t.area, t.tema HAVING count(*) >= 5
        ORDER BY sum(t.ultimo)::numeric / sum(t.n) LIMIT 200) q),
      -- Semana 0 = la actual: [respuestas, estudiantes que practicaron]
      'semanas', (SELECT coalesce(jsonb_object_agg(w.semana, jsonb_build_array(w.n, w.quienes)), '{}'::jsonb) FROM (
        SELECT floor(extract(epoch FROM (now() - a.attempted_at)) / 604800)::int AS semana, count(*) AS n, count(DISTINCT a.estudiante) AS quienes
        FROM a WHERE a.attempted_at > now() - interval '56 days' GROUP BY 1) w)));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_proceso_direccion(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_proceso_direccion(uuid, uuid) TO authenticated;
