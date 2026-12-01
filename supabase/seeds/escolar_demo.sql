-- Datos FICTICIOS del control academico: un colegio de demostracion (es_demo = true), grados 1.º a 11.º con grupos A, B y C, 22 estudiantes por grupo.
-- Requiere la migracion 106. No crea cuentas: estudiantes y docentes son filas de escolar.persona sin usuario.
-- Se puede ejecutar mas de una vez: si el colegio de demostracion ya existe, no hace nada.
-- Quien lo vera se agrega aparte:  INSERT INTO escolar.membresia VALUES ('d0000000-0000-4000-8000-000000000001', '<id del perfil>', 'coordinador');
-- Para borrarlo (solo este colegio): primero sus notas, actividades y matriculas, luego las personas y la institucion.

DO $seed$
DECLARE
  k_inst constant uuid := 'd0000000-0000-4000-8000-000000000001';
  v_anio uuid;
  nombres text[] := ARRAY['Valeria','Santiago','Mariana','Samuel','Isabella','Matías','Sofía','Sebastián','Luciana','Emiliano','Gabriela','Nicolás','Antonella','Tomás','Salomé','Alejandro','Emma','Daniel','Julieta','Martín','Sara','Andrés','Camila','Felipe','Laura','Juan José','María José','David','Manuela','Simón','Paulina','Jerónimo'];
  apellidos text[] := ARRAY['Arrieta','Barrios','Cabarcas','Del Valle','Escorcia','Fontalvo','Guette','Herrera','Insignares','Julio','Maldonado','Narváez','Orozco','Pertuz','Quintero','Robles','Sarmiento','Támara','Urueta','Villalba','Zambrano','Altamar','Blanco','Charris','De la Hoz','Meriño','Polo','Ruiz','Salas','Torres','Vargas','Acosta','Mercado','Lozano','Peña','Cantillo','Ariza'];
BEGIN
  IF EXISTS (SELECT 1 FROM escolar.institucion WHERE id = k_inst) THEN
    RAISE NOTICE 'El colegio de demostración ya existe: no se cambia nada.';
    RETURN;
  END IF;

  INSERT INTO escolar.institucion (id, nombre, lema, es_demo)
  VALUES (k_inst, 'Colegio de Demostración', 'Datos ficticios para probar el sistema', true);
  INSERT INTO escolar.anio_lectivo (institucion_id, anio) VALUES (k_inst, 2026) RETURNING id INTO v_anio;

  INSERT INTO escolar.periodo (anio_id, numero, nombre, peso, cerrado) VALUES
    (v_anio, 1, 'Periodo 1', 25, true), (v_anio, 2, 'Periodo 2', 25, false), (v_anio, 3, 'Periodo 3', 25, false), (v_anio, 4, 'Periodo 4', 25, false);
  INSERT INTO escolar.componente (institucion_id, nombre, peso, orden) VALUES
    (k_inst, 'Saber', 40, 1), (k_inst, 'Hacer', 40, 2), (k_inst, 'Ser', 20, 3);
  INSERT INTO escolar.asignatura (institucion_id, nombre, orden)
  SELECT k_inst, t.nombre, t.orden FROM unnest(ARRAY['Matemáticas','Lengua Castellana','Inglés','Ciencias Naturales','Ciencias Sociales','Tecnología e Informática','Educación Artística','Educación Física','Ética y Valores']) WITH ORDINALITY AS t(nombre, orden);

  INSERT INTO escolar.grupo (anio_id, grado, letra)
  SELECT v_anio, g, l FROM generate_series(1, 11) g, unnest(ARRAY['A','B','C']) l;

  -- Tres docentes por asignatura: 1.º-4.º, 5.º-8.º y 9.º-11.º.
  CREATE TEMP TABLE t_docente ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, a.id AS asignatura_id, tramo, row_number() OVER (ORDER BY a.orden, tramo) AS n
  FROM escolar.asignatura a, generate_series(1, 3) tramo WHERE a.institucion_id = k_inst;
  INSERT INTO escolar.persona (id, institucion_id, nombres, apellidos)
  SELECT id, k_inst, 'Docente ' || nombres[1 + (n * 5 % cardinality(nombres))::int], apellidos[1 + (n * 11 % cardinality(apellidos))::int] FROM t_docente;
  INSERT INTO escolar.asignacion (grupo_id, asignatura_id, docente_id)
  SELECT g.id, d.asignatura_id, d.id
  FROM escolar.grupo g JOIN t_docente d ON d.tramo = CASE WHEN g.grado <= 4 THEN 1 WHEN g.grado <= 8 THEN 2 ELSE 3 END
  WHERE g.anio_id = v_anio;

  CREATE TEMP TABLE t_estudiante ON COMMIT DROP AS
  SELECT gen_random_uuid() AS id, g.id AS grupo_id, row_number() OVER (ORDER BY g.grado, g.letra, s)::int AS n
  FROM escolar.grupo g, generate_series(1, 22) s WHERE g.anio_id = v_anio;
  INSERT INTO escolar.persona (id, institucion_id, nombres, apellidos)
  SELECT id, k_inst, nombres[1 + (n * 7 % cardinality(nombres))],
         apellidos[1 + (n * 13 % cardinality(apellidos))] || ' ' || apellidos[1 + ((n * 17 + n / 37) % cardinality(apellidos))]
  FROM t_estudiante;
  INSERT INTO escolar.matricula (grupo_id, estudiante_id) SELECT grupo_id, id FROM t_estudiante;

  -- Periodos 1 y 2: cinco actividades por asignacion.
  INSERT INTO escolar.actividad (asignacion_id, periodo_id, componente_id, nombre, creada_en)
  SELECT s.id, p.id, c.id, x.nombre, timestamptz '2026-02-01' + (p.numero * 60 + x.orden) * interval '1 day'
  FROM escolar.asignacion s
  JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
  JOIN escolar.periodo p ON p.anio_id = v_anio AND p.numero IN (1, 2)
  CROSS JOIN (VALUES ('Saber','Quiz',1), ('Saber','Evaluación',2), ('Hacer','Taller',3), ('Hacer','Exposición',4), ('Ser','Actitud y compromiso',5)) AS x(componente, nombre, orden)
  JOIN escolar.componente c ON c.institucion_id = k_inst AND c.nombre = x.componente;

  -- Notas inventadas: cada estudiante tiene un nivel base y cada actividad varia alrededor. En el periodo 2 faltan notas.
  INSERT INTO escolar.nota (actividad_id, estudiante_id, valor)
  SELECT a.id, m.estudiante_id,
         greatest(20, least(100, 48 + ((hashtext(e.apellidos || e.nombres || e.id::text) & 2147483647) % 46) + ((hashtext(a.id::text || e.id::text) & 2147483647) % 21) - 10))::smallint
  FROM escolar.actividad a
  JOIN escolar.periodo p ON p.id = a.periodo_id AND p.anio_id = v_anio
  JOIN escolar.asignacion s ON s.id = a.asignacion_id
  JOIN escolar.matricula m ON m.grupo_id = s.grupo_id
  JOIN escolar.persona e ON e.id = m.estudiante_id
  WHERE p.numero = 1
     OR (p.numero = 2 AND a.nombre IN ('Quiz', 'Taller'))
     OR (p.numero = 2 AND a.nombre = 'Exposición' AND (hashtext(a.id::text || m.estudiante_id::text) & 2147483647) % 3 = 0);
END
$seed$;

-- Despues de una carga masiva: estadisticas al dia, o los reportes salen lentos.
ANALYZE escolar.institucion, escolar.anio_lectivo, escolar.periodo, escolar.componente, escolar.persona, escolar.membresia, escolar.grupo, escolar.matricula, escolar.asignatura, escolar.asignacion, escolar.actividad, escolar.nota, escolar.nota_historial;
