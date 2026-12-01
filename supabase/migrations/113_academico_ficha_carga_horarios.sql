-- 113: control academico — ficha del estudiante con acudientes, carga academica y horarios. Aditiva sobre 106-112.
-- Datos de contacto y documento (menores): solo rectoria, coordinacion y secretaria; un docente ve de sus estudiantes lo academico, sin contacto.
-- Para deshacer: DROP FUNCTION public.escolar_estudiantes(uuid), public.escolar_ficha(uuid), public.escolar_guardar_ficha(uuid, jsonb), public.escolar_carga(uuid),
--   public.escolar_asignar_docente(uuid, uuid), public.escolar_poner_horario(uuid, smallint, smallint, uuid); DROP TABLE escolar.horario, escolar.acudiente;
--   ALTER TABLE escolar.persona DROP COLUMN documento, DROP COLUMN fecha_nacimiento;

ALTER TABLE escolar.persona ADD COLUMN IF NOT EXISTS documento text;
ALTER TABLE escolar.persona ADD COLUMN IF NOT EXISTS fecha_nacimiento date;

CREATE TABLE IF NOT EXISTS escolar.acudiente (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 3 AND 120),
  parentesco text NOT NULL DEFAULT '' CHECK (length(parentesco) <= 40),
  telefono text NOT NULL DEFAULT '' CHECK (length(telefono) <= 30),
  correo text NOT NULL DEFAULT '' CHECK (length(correo) <= 120),
  principal boolean NOT NULL DEFAULT false,
  anulado_en timestamptz
);
CREATE INDEX IF NOT EXISTS idx_acudiente_estudiante ON escolar.acudiente(estudiante_id) WHERE anulado_en IS NULL;

CREATE TABLE IF NOT EXISTS escolar.horario (
  grupo_id uuid NOT NULL REFERENCES escolar.grupo(id) ON DELETE CASCADE,
  dia smallint NOT NULL CHECK (dia BETWEEN 1 AND 6),
  hora smallint NOT NULL CHECK (hora BETWEEN 1 AND 12),
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  PRIMARY KEY (grupo_id, dia, hora)
);
CREATE INDEX IF NOT EXISTS idx_horario_asignacion ON escolar.horario(asignacion_id);
ALTER TABLE escolar.acudiente ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.horario ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.escolar_estudiantes(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  RETURN (
    SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra) ORDER BY g.grado, g.letra, e.apellidos, e.nombres, e.id), '[]'::jsonb)
    FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id
    JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
    WHERE al.institucion_id = p_institucion AND m.estado = 'activa' AND (v_todo OR escolar.da_clase_a(p_institucion, e.id)));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_ficha(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  e escolar.persona%ROWTYPE;
  m record;
  v_contacto boolean;
BEGIN
  SELECT * INTO e FROM escolar.persona x WHERE x.id = p_estudiante;
  v_contacto := e.id IS NOT NULL AND escolar.tiene_rol(e.institucion_id, ARRAY['rector', 'coordinador', 'secretaria']);
  IF e.id IS NULL OR NOT (v_contacto OR (escolar.tiene_rol(e.institucion_id, ARRAY['docente']) AND escolar.da_clase_a(e.institucion_id, e.id))) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT g.id AS grupo_id, g.grado, g.letra, g.anio_id INTO m
  FROM escolar.matricula x JOIN escolar.grupo g ON g.id = x.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
  WHERE x.estudiante_id = p_estudiante AND x.estado = 'activa' LIMIT 1;
  IF m.grupo_id IS NULL THEN
    RAISE EXCEPTION 'sin_matricula' USING ERRCODE = '22023';
  END IF;
  RETURN jsonb_build_object(
    'nombre', e.apellidos || ' ' || e.nombres, 'grado', m.grado, 'letra', m.letra,
    'ver_contacto', v_contacto,
    'puede_editar', escolar.tiene_rol(e.institucion_id, ARRAY['coordinador', 'secretaria']),
    'documento', CASE WHEN v_contacto THEN e.documento END,
    'fecha_nacimiento', CASE WHEN v_contacto THEN e.fecha_nacimiento END,
    'acudientes', CASE WHEN v_contacto THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'parentesco', a.parentesco, 'telefono', a.telefono, 'correo', a.correo, 'principal', a.principal) ORDER BY a.principal DESC, a.nombre), '[]'::jsonb)
                    FROM escolar.acudiente a WHERE a.estudiante_id = e.id AND a.anulado_en IS NULL) ELSE '[]'::jsonb END,
    -- Un docente solo ve las notas de las asignaturas que le da.
    'notas', (SELECT coalesce(jsonb_agg(jsonb_build_object('periodo', p.numero, 'asignatura', sub.nombre, 'valor', d.valor) ORDER BY sub.orden, sub.nombre, p.numero), '[]'::jsonb)
              FROM escolar.definitivas_grupo(m.grupo_id) d
              JOIN escolar.periodo p ON p.id = d.periodo_id
              JOIN escolar.asignacion s ON s.id = d.asignacion_id
              JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
              LEFT JOIN escolar.persona doc ON doc.id = s.docente_id
              WHERE d.estudiante_id = e.id AND (v_contacto OR doc.usuario_id = (SELECT auth.uid()))),
    'asistencia', (SELECT jsonb_build_object('faltas', count(*) FILTER (WHERE a.estado = 'falto'), 'retardos', count(*) FILTER (WHERE a.estado = 'retardo'),
                     'evasiones', count(*) FILTER (WHERE a.estado = 'evasion'), 'justificadas', count(*) FILTER (WHERE a.justificacion IS NOT NULL))
                   FROM escolar.asistencia a WHERE a.estudiante_id = e.id AND a.estado <> 'asistio'),
    'citaciones', CASE WHEN v_contacto THEN (SELECT count(*) FROM escolar.citacion c WHERE c.estudiante_id = e.id AND c.estado <> 'anulada') END,
    'observaciones', (SELECT count(*) FROM escolar.observacion_estudiante oe JOIN escolar.observacion o ON o.id = oe.observacion_id
                      WHERE oe.estudiante_id = e.id AND o.estado <> 'anulada' AND escolar.puede_ver_observacion(o.id)));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_guardar_ficha(p_estudiante uuid, p_datos jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  a record;
  v_ids uuid[] := '{}';
  v_id uuid;
BEGIN
  SELECT x.institucion_id INTO v_institucion FROM escolar.persona x WHERE x.id = p_estudiante FOR UPDATE;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF jsonb_array_length(coalesce(p_datos->'acudientes', '[]')) > 8 OR length(coalesce(p_datos->>'documento', '')) > 30 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.persona x SET documento = nullif(btrim(coalesce(p_datos->>'documento', '')), ''), fecha_nacimiento = nullif(p_datos->>'fecha_nacimiento', '')::date WHERE x.id = p_estudiante;
  FOR a IN SELECT * FROM jsonb_to_recordset(coalesce(p_datos->'acudientes', '[]')) AS r(id uuid, nombre text, parentesco text, telefono text, correo text, principal boolean) LOOP
    IF a.id IS NULL THEN
      INSERT INTO escolar.acudiente (estudiante_id, nombre, parentesco, telefono, correo, principal)
      VALUES (p_estudiante, btrim(a.nombre), coalesce(a.parentesco, ''), coalesce(a.telefono, ''), coalesce(a.correo, ''), coalesce(a.principal, false)) RETURNING id INTO v_id;
    ELSE
      UPDATE escolar.acudiente x SET nombre = btrim(a.nombre), parentesco = coalesce(a.parentesco, ''), telefono = coalesce(a.telefono, ''), correo = coalesce(a.correo, ''), principal = coalesce(a.principal, false)
      WHERE x.id = a.id AND x.estudiante_id = p_estudiante AND x.anulado_en IS NULL RETURNING x.id INTO v_id;
      IF v_id IS NULL THEN
        RAISE EXCEPTION 'acudiente_no_existe' USING ERRCODE = '22023';
      END IF;
    END IF;
    v_ids := v_ids || v_id;
  END LOOP;
  -- Los que ya no vienen se anulan, no se borran.
  UPDATE escolar.acudiente x SET anulado_en = now() WHERE x.estudiante_id = p_estudiante AND x.anulado_en IS NULL AND NOT (x.id = ANY (v_ids));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_carga(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  RETURN (
    WITH cursos AS (
      SELECT s.id, s.grupo_id, g.grado, g.letra, sub.nombre AS asignatura, sub.orden, s.docente_id, d.usuario_id,
             nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), '') AS docente
      FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id
      JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      LEFT JOIN escolar.persona d ON d.id = s.docente_id
    ), visibles AS (
      -- Un docente ve sus cursos y, para el horario, todo lo de los grupos donde da clase.
      SELECT c.* FROM cursos c WHERE v_todo OR c.grupo_id IN (SELECT x.grupo_id FROM cursos x WHERE x.usuario_id = (SELECT auth.uid()))
    )
    SELECT jsonb_build_object(
      'puede_editar', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
      'docentes', (SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('id', v.docente_id, 'nombre', v.docente)), '[]'::jsonb) FROM visibles v WHERE v.docente_id IS NOT NULL AND (v_todo OR v.usuario_id = (SELECT auth.uid()))),
      'asignaciones', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', v.id, 'grupo', v.grupo_id, 'grado', v.grado, 'letra', v.letra, 'asignatura', v.asignatura, 'docente', v.docente_id, 'docente_nombre', v.docente) ORDER BY v.grado, v.letra, v.orden), '[]'::jsonb) FROM visibles v),
      'horario', (SELECT coalesce(jsonb_agg(jsonb_build_array(h.grupo_id, h.dia, h.hora, h.asignacion_id)), '[]'::jsonb) FROM escolar.horario h JOIN visibles v ON v.id = h.asignacion_id)));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_asignar_docente(p_asignacion uuid, p_docente uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT escolar.tiene_rol(v.institucion_id, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_docente IS NOT NULL AND NOT EXISTS (SELECT 1 FROM escolar.persona d JOIN escolar.asignacion s ON s.docente_id = d.id WHERE d.id = p_docente AND d.institucion_id = v.institucion_id) THEN
    RAISE EXCEPTION 'docente_invalido' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM escolar.horario mio
             JOIN escolar.horario otro ON otro.dia = mio.dia AND otro.hora = mio.hora AND otro.asignacion_id <> mio.asignacion_id
             JOIN escolar.asignacion s ON s.id = otro.asignacion_id AND s.docente_id = p_docente
             WHERE mio.asignacion_id = p_asignacion) THEN
    RAISE EXCEPTION 'cruce_de_horario' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.asignacion s SET docente_id = p_docente WHERE s.id = p_asignacion;
END
$f$;

-- p_asignacion NULL deja la hora libre.
CREATE OR REPLACE FUNCTION public.escolar_poner_horario(p_grupo uuid, p_dia smallint, p_hora smallint, p_asignacion uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_docente uuid;
BEGIN
  SELECT al.institucion_id INTO v_institucion FROM escolar.grupo g JOIN escolar.anio_lectivo al ON al.id = g.anio_id WHERE g.id = p_grupo;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_asignacion IS NULL THEN
    DELETE FROM escolar.horario h WHERE h.grupo_id = p_grupo AND h.dia = p_dia AND h.hora = p_hora;
    RETURN;
  END IF;
  SELECT s.docente_id INTO v_docente FROM escolar.asignacion s WHERE s.id = p_asignacion AND s.grupo_id = p_grupo;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'asignacion_invalida' USING ERRCODE = '22023';
  END IF;
  -- Un docente no puede estar en dos grupos a la misma hora.
  PERFORM pg_advisory_xact_lock(hashtext('horario:' || coalesce(v_docente::text, '')));
  IF EXISTS (SELECT 1 FROM escolar.horario h JOIN escolar.asignacion s ON s.id = h.asignacion_id
             WHERE h.dia = p_dia AND h.hora = p_hora AND h.grupo_id <> p_grupo AND s.docente_id = v_docente) THEN
    RAISE EXCEPTION 'cruce_de_horario' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.horario (grupo_id, dia, hora, asignacion_id) VALUES (p_grupo, p_dia, p_hora, p_asignacion)
  ON CONFLICT (grupo_id, dia, hora) DO UPDATE SET asignacion_id = EXCLUDED.asignacion_id;
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_estudiantes(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_ficha(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_ficha(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_carga(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_asignar_docente(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_poner_horario(uuid, smallint, smallint, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_estudiantes(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_ficha(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_ficha(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_carga(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_asignar_docente(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_poner_horario(uuid, smallint, smallint, uuid) TO authenticated;
