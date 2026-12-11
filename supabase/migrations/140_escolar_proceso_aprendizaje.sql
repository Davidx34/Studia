-- 140: SOI, lectura del proceso de aprendizaje de un curso (sobre el vinculo de la migracion 117).
--   Resume la practica en la app: por estudiante y tema, cuantas preguntas acerto la PRIMERA vez y cuantas en el ULTIMO intento;
--   que sigue fallando tras repetir, en que semanas practico, y las preguntas que mas confunden al curso.
--   Solo lectura. Lo ve quien ya puede ver esa planilla. No sale de la base ningun dato hacia servicios de IA.
-- Para deshacer: DROP FUNCTION public.escolar_proceso_aprendizaje(uuid).

CREATE OR REPLACE FUNCTION public.escolar_proceso_aprendizaje(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_clase uuid;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT x.classroom_id INTO v_clase FROM escolar.asignacion x WHERE x.id = p_asignacion;
  RETURN (
    WITH est AS (
      SELECT e.id, e.apellidos || ' ' || e.nombres AS nombre, e.usuario_id
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'
    ), a AS (
      SELECT e.id AS estudiante, q.question_id, coalesce(nullif(q.concept_tag, ''), 'sin_tema') AS tema, q.was_correct, q.answer_given, q.attempted_at, q.id AS intento
      FROM est e JOIN public.question_attempts q ON q.student_id = e.usuario_id AND q.classroom_id = v_clase
    ), p AS (
      SELECT a.estudiante, a.question_id, min(a.tema) AS tema,
        (array_agg(a.was_correct ORDER BY a.attempted_at, a.intento))[1] AS primero,
        (array_agg(a.was_correct ORDER BY a.attempted_at DESC, a.intento DESC))[1] AS ultimo,
        count(*) FILTER (WHERE NOT a.was_correct) AS fallos, count(*) AS intentos
      FROM a GROUP BY a.estudiante, a.question_id
    ), t AS (
      SELECT p.estudiante, jsonb_object_agg(p.tema, jsonb_build_array(p.n, p.primero, p.ultimo, p.repetidos)) AS temas
      FROM (SELECT p.estudiante, p.tema, count(*) AS n, count(*) FILTER (WHERE p.primero) AS primero, count(*) FILTER (WHERE p.ultimo) AS ultimo,
              count(*) FILTER (WHERE p.fallos >= 2 AND NOT p.ultimo) AS repetidos
            FROM p GROUP BY p.estudiante, p.tema) p
      GROUP BY p.estudiante
    ), s AS (
      -- Semana 0 = la actual; se miran las ultimas ocho.
      SELECT a.estudiante, floor(extract(epoch FROM (now() - a.attempted_at)) / 604800)::int AS semana, count(*) AS n,
             count(DISTINCT (a.attempted_at AT TIME ZONE 'America/Bogota')::date) AS dias
      FROM a WHERE a.attempted_at > now() - interval '56 days' GROUP BY 1, 2
    ), dificiles AS (
      SELECT p.question_id, min(p.tema) AS tema, count(*) AS respondieron, count(*) FILTER (WHERE NOT p.primero) AS fallaron, count(*) FILTER (WHERE NOT p.ultimo) AS siguen
      FROM p GROUP BY p.question_id HAVING count(*) >= 3 AND count(*) FILTER (WHERE NOT p.primero) >= 2
      ORDER BY count(*) FILTER (WHERE NOT p.primero)::numeric / count(*) DESC, count(*) DESC LIMIT 8
    ), erradas AS (
      SELECT a.question_id,
        mode() WITHIN GROUP (ORDER BY CASE
          WHEN a.answer_given ? 'selectedIndex' THEN lq.opts ->> ((a.answer_given ->> 'selectedIndex')::int)
          WHEN a.answer_given ? 'selected' THEN CASE a.answer_given ->> 'selected' WHEN 'true' THEN 'Verdadero' ELSE 'Falso' END
          ELSE a.answer_given ->> 'text' END) AS respuesta
      FROM a JOIN dificiles d ON d.question_id = a.question_id JOIN public.lesson_questions lq ON lq.id = a.question_id
      WHERE NOT a.was_correct GROUP BY a.question_id
    )
    SELECT jsonb_build_object(
      'temas', (SELECT coalesce(jsonb_object_agg(c.tag, jsonb_build_object('nombre', c.label, 'modulo', m.title)), '{}'::jsonb)
                FROM public.classroom_concepts c LEFT JOIN public.content_modules m ON m.id = c.module_id WHERE c.classroom_id = v_clase),
      'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.nombre, 'vinculado', e.usuario_id IS NOT NULL,
          'temas', coalesce(t.temas, '{}'::jsonb),
          'semanas', coalesce((SELECT jsonb_object_agg(s.semana, jsonb_build_array(s.n, s.dias)) FROM s WHERE s.estudiante = e.id), '{}'::jsonb),
          'ultima', (SELECT max(a.attempted_at) FROM a WHERE a.estudiante = e.id)) ORDER BY e.nombre, e.id), '[]'::jsonb)
        FROM est e LEFT JOIN t ON t.estudiante = e.id),
      'preguntas', (SELECT coalesce(jsonb_agg(jsonb_build_object('tema', d.tema, 'texto', lq.q, 'respondieron', d.respondieron, 'fallaron', d.fallaron, 'siguen', d.siguen, 'error', x.respuesta)
          ORDER BY d.fallaron::numeric / d.respondieron DESC, d.respondieron DESC), '[]'::jsonb)
        FROM dificiles d JOIN public.lesson_questions lq ON lq.id = d.question_id LEFT JOIN erradas x ON x.question_id = d.question_id)));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_proceso_aprendizaje(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_proceso_aprendizaje(uuid) TO authenticated;
