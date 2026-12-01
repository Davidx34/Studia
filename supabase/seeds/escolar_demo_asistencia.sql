-- Asistencia FICTICIA para el colegio de demostracion (requiere 106, 108 y escolar_demo.sql).
-- Cuatro clases recientes de cada asignacion, con algunas faltas, retardos y evasiones. Si ya hay asistencia, no hace nada.
DO $seed$
DECLARE
  k_inst constant uuid := 'd0000000-0000-4000-8000-000000000001';
BEGIN
  IF EXISTS (SELECT 1 FROM escolar.sesion_clase) OR NOT EXISTS (SELECT 1 FROM escolar.institucion WHERE id = k_inst) THEN RETURN; END IF;

  INSERT INTO escolar.sesion_clase (asignacion_id, fecha, hora)
  SELECT s.id, d.fecha, 1 + (sub.orden % 7)
  FROM escolar.asignacion s
  JOIN escolar.asignatura sub ON sub.id = s.asignatura_id AND sub.institucion_id = k_inst
  CROSS JOIN (
    SELECT x::date AS fecha FROM generate_series((now() AT TIME ZONE 'America/Bogota')::date - 20, (now() AT TIME ZONE 'America/Bogota')::date - 1, interval '1 day') x
    WHERE extract(isodow FROM x) < 6 ORDER BY x DESC LIMIT 4
  ) d;

  -- Unos pocos estudiantes (uno de cada 23) faltan mucho mas, para que haya a quien citar.
  INSERT INTO escolar.asistencia (sesion_id, estudiante_id, estado)
  SELECT sc.id, m.estudiante_id,
         CASE WHEN h.azar < h.limite / 2 THEN 'falto' WHEN h.azar < h.limite * 4 / 5 THEN 'retardo' WHEN h.azar < h.limite THEN 'evasion' ELSE 'asistio' END
  FROM escolar.sesion_clase sc
  JOIN escolar.asignacion s ON s.id = sc.asignacion_id
  JOIN escolar.matricula m ON m.grupo_id = s.grupo_id AND m.estado = 'activa'
  CROSS JOIN LATERAL (
    SELECT (hashtext(sc.id::text || m.estudiante_id::text) & 2147483647) % 1000 AS azar,
           CASE WHEN (hashtext(m.estudiante_id::text) & 2147483647) % 23 = 0 THEN 120 ELSE 5 END AS limite
  ) h;
END $seed$;

ANALYZE escolar.sesion_clase, escolar.asistencia, escolar.citacion;
