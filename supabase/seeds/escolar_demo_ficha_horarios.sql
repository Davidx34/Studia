-- Datos FICTICIOS de acudientes y horarios del colegio de demostracion (requiere 113). Se puede repetir: no duplica.
DO $seed$
DECLARE
  k_inst constant uuid := 'd0000000-0000-4000-8000-000000000001';
BEGIN
  IF NOT EXISTS (SELECT 1 FROM escolar.acudiente) THEN
    -- Telefonos y correos que no existen (prefijo 000 y dominio .invalid).
    INSERT INTO escolar.acudiente (estudiante_id, nombre, parentesco, telefono, correo, principal)
    SELECT e.id, 'Acudiente de ' || e.nombres, CASE WHEN (hashtext(e.id::text) & 1) = 0 THEN 'Madre' ELSE 'Padre' END,
           '000 ' || lpad(((hashtext(e.id::text) & 2147483647) % 10000000)::text, 7, '0'), 'acudiente.' || left(e.id::text, 8) || '@ejemplo.invalid', true
    FROM escolar.persona e JOIN escolar.matricula m ON m.estudiante_id = e.id WHERE e.institucion_id = k_inst;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM escolar.horario) THEN
    -- 6 horas por dia. En cada franja, los grupos de un mismo tramo de docentes reciben asignaturas distintas: sin cruces.
    WITH grupos AS (
      SELECT g.id, CASE WHEN g.grado <= 4 THEN 1 WHEN g.grado <= 8 THEN 2 ELSE 3 END AS tramo,
             row_number() OVER (PARTITION BY CASE WHEN g.grado <= 4 THEN 1 WHEN g.grado <= 8 THEN 2 ELSE 3 END ORDER BY g.grado, g.letra) - 1 AS n
      FROM escolar.grupo g JOIN escolar.anio_lectivo al ON al.id = g.anio_id WHERE al.institucion_id = k_inst
    )
    INSERT INTO escolar.horario (grupo_id, dia, hora, asignacion_id)
    SELECT g.id, d, h, s.id
    FROM grupos g
    CROSS JOIN generate_series(1, 5) d
    CROSS JOIN generate_series(1, 6) h
    JOIN escolar.asignatura a ON a.institucion_id = k_inst AND a.orden = 1 + ((g.n + (d - 1) * 6 + h - 1) % 12)
    JOIN escolar.asignacion s ON s.grupo_id = g.id AND s.asignatura_id = a.id;
  END IF;
END $seed$;
ANALYZE escolar.acudiente, escolar.horario;
