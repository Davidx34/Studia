-- 108: control academico — asistencia por clase, justificaciones y citaciones.
-- Aditiva sobre 106/107. Mismas reglas: tablas del esquema `escolar` sin acceso directo; todo pasa por funciones public.escolar_*.
-- Regla de citacion: al juntar N novedades sin justificar (falta, retardo o evasion) que no esten ya en una citacion, el estudiante aparece «para citar».
-- N = institucion.umbral_citacion (3). La citacion la crea la coordinacion: el sistema avisa, no cita solo.
-- Para deshacer: DROP FUNCTION public.escolar_asistencia(uuid, date, smallint), public.escolar_guardar_asistencia(uuid, date, smallint, jsonb, integer),
--   public.escolar_citaciones(uuid), public.escolar_novedades_estudiante(uuid), public.escolar_justificar(uuid, uuid, text, text),
--   public.escolar_citar(uuid, text, timestamptz), public.escolar_actualizar_citacion(uuid, text, timestamptz, text);
--   DROP TABLE escolar.asistencia_historial, escolar.asistencia, escolar.sesion_clase, escolar.citacion; ALTER TABLE escolar.institucion DROP COLUMN umbral_citacion;

ALTER TABLE escolar.institucion ADD COLUMN IF NOT EXISTS umbral_citacion smallint NOT NULL DEFAULT 3 CHECK (umbral_citacion BETWEEN 1 AND 30);

CREATE TABLE IF NOT EXISTS escolar.sesion_clase (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  fecha         date NOT NULL,
  hora          smallint NOT NULL CHECK (hora BETWEEN 1 AND 12),
  version       integer NOT NULL DEFAULT 1,
  tomada_por    uuid,
  tomada_en     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (asignacion_id, fecha, hora)
);

CREATE TABLE IF NOT EXISTS escolar.citacion (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  estudiante_id  uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  motivo         text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 1 AND 500),
  novedades      smallint NOT NULL DEFAULT 0,
  fecha_cita     timestamptz,
  estado         text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'atendida', 'no_asistio', 'anulada')),
  observaciones  text NOT NULL DEFAULT '' CHECK (length(observaciones) <= 1000),
  creada_por     uuid,
  creada_en      timestamptz NOT NULL DEFAULT now(),
  actualizada_por uuid,
  actualizada_en  timestamptz
);
CREATE INDEX IF NOT EXISTS idx_citacion_institucion ON escolar.citacion(institucion_id, creada_en DESC);
CREATE INDEX IF NOT EXISTS idx_citacion_estudiante ON escolar.citacion(estudiante_id);

CREATE TABLE IF NOT EXISTS escolar.asistencia (
  sesion_id          uuid NOT NULL REFERENCES escolar.sesion_clase(id) ON DELETE CASCADE,
  estudiante_id      uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  estado             text NOT NULL CHECK (estado IN ('asistio', 'falto', 'retardo', 'evasion')),
  justificacion      text CHECK (justificacion IN ('calamidad', 'medica', 'permitida')),
  justificacion_nota text NOT NULL DEFAULT '' CHECK (length(justificacion_nota) <= 500),
  justificada_por    uuid,
  justificada_en     timestamptz,
  citacion_id        uuid REFERENCES escolar.citacion(id) ON DELETE SET NULL,
  PRIMARY KEY (sesion_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_asistencia_estudiante ON escolar.asistencia(estudiante_id);
-- Solo las novedades abiertas: es lo que se consulta para saber a quien citar.
CREATE INDEX IF NOT EXISTS idx_asistencia_abiertas ON escolar.asistencia(estudiante_id) WHERE estado <> 'asistio' AND justificacion IS NULL AND citacion_id IS NULL;

CREATE TABLE IF NOT EXISTS escolar.asistencia_historial (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  sesion_id     uuid NOT NULL,
  estudiante_id uuid NOT NULL,
  anterior      text,
  nuevo         text,
  usuario_id    uuid,
  en            timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE escolar.sesion_clase         ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.citacion             ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.asistencia           ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.asistencia_historial ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION escolar.tiene_rol(p_institucion uuid, p_roles text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (SELECT 1 FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = (SELECT auth.uid()) AND m.rol = ANY (p_roles))
$f$;

CREATE OR REPLACE FUNCTION public.escolar_asistencia(p_asignacion uuid, p_fecha date, p_hora smallint) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s record;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT x.id, x.version, x.tomada_en INTO s FROM escolar.sesion_clase x WHERE x.asignacion_id = p_asignacion AND x.fecha = p_fecha AND x.hora = p_hora;
  RETURN jsonb_build_object(
    'puede_editar', v.puede_editar, 'version', coalesce(s.version, 0), 'tomada_en', s.tomada_en,
    'estudiantes', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'estado', a.estado, 'justificacion', a.justificacion,
        -- Novedades sin justificar de esta clase en el año: para que el docente vea el antecedente.
        'abiertas', (SELECT count(*) FROM escolar.asistencia h JOIN escolar.sesion_clase hs ON hs.id = h.sesion_id
                     WHERE h.estudiante_id = e.id AND hs.asignacion_id = p_asignacion AND h.estado <> 'asistio' AND h.justificacion IS NULL)
      ) ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id
      LEFT JOIN escolar.asistencia a ON a.sesion_id = s.id AND a.estudiante_id = e.id
      WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'));
END
$f$;

-- Guarda la lista completa de una clase. p_version es la que se vio (0 = no se habia tomado): si otra persona la guardo antes, no se pisa.
CREATE OR REPLACE FUNCTION public.escolar_guardar_asistencia(p_asignacion uuid, p_fecha date, p_hora smallint, p_registros jsonb, p_version integer) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s escolar.sesion_clase%ROWTYPE;
  v_distintos integer;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_fecha > (now() AT TIME ZONE 'America/Bogota')::date THEN
    RAISE EXCEPTION 'fecha_futura' USING ERRCODE = '22023';
  END IF;
  IF jsonb_typeof(p_registros) IS DISTINCT FROM 'array' OR jsonb_array_length(p_registros) NOT BETWEEN 1 AND 100 THEN
    RAISE EXCEPTION 'registros_invalidos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_to_recordset(p_registros) AS r(estudiante uuid, estado text)
             WHERE r.estado IS NULL OR r.estado NOT IN ('asistio', 'falto', 'retardo', 'evasion')
                OR NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = r.estudiante AND m.estado = 'activa')) THEN
    RAISE EXCEPTION 'registros_invalidos' USING ERRCODE = '22023';
  END IF;

  INSERT INTO escolar.sesion_clase (asignacion_id, fecha, hora, version, tomada_por) VALUES (p_asignacion, p_fecha, p_hora, 1, (SELECT auth.uid()))
  ON CONFLICT (asignacion_id, fecha, hora) DO NOTHING
  RETURNING * INTO s;

  IF s.id IS NULL THEN
    SELECT * INTO s FROM escolar.sesion_clase x WHERE x.asignacion_id = p_asignacion AND x.fecha = p_fecha AND x.hora = p_hora FOR UPDATE;
    SELECT count(*) INTO v_distintos FROM jsonb_to_recordset(p_registros) AS r(estudiante uuid, estado text)
      LEFT JOIN escolar.asistencia a ON a.sesion_id = s.id AND a.estudiante_id = r.estudiante WHERE a.estado IS DISTINCT FROM r.estado;
    -- Reenviar lo que ya quedo guardado (se perdio la respuesta) no es un conflicto ni un cambio.
    IF v_distintos = 0 THEN
      RETURN s.version;
    END IF;
    IF s.version IS DISTINCT FROM p_version THEN
      RAISE EXCEPTION 'conflicto' USING ERRCODE = '40001';
    END IF;
    UPDATE escolar.sesion_clase x SET version = x.version + 1, tomada_por = (SELECT auth.uid()), tomada_en = now() WHERE x.id = s.id RETURNING * INTO s;
  END IF;

  INSERT INTO escolar.asistencia_historial (sesion_id, estudiante_id, anterior, nuevo, usuario_id)
  SELECT s.id, r.estudiante, a.estado, r.estado, (SELECT auth.uid())
  FROM jsonb_to_recordset(p_registros) AS r(estudiante uuid, estado text)
  JOIN escolar.asistencia a ON a.sesion_id = s.id AND a.estudiante_id = r.estudiante WHERE a.estado IS DISTINCT FROM r.estado;

  -- Si pasa a «asistio», la justificacion y la citacion dejan de aplicar.
  INSERT INTO escolar.asistencia AS a (sesion_id, estudiante_id, estado)
  SELECT s.id, r.estudiante, r.estado FROM jsonb_to_recordset(p_registros) AS r(estudiante uuid, estado text)
  ON CONFLICT (sesion_id, estudiante_id) DO UPDATE SET
    estado = EXCLUDED.estado,
    justificacion = CASE WHEN EXCLUDED.estado = 'asistio' THEN NULL ELSE a.justificacion END,
    justificacion_nota = CASE WHEN EXCLUDED.estado = 'asistio' THEN '' ELSE a.justificacion_nota END,
    citacion_id = CASE WHEN EXCLUDED.estado = 'asistio' THEN NULL ELSE a.citacion_id END;

  RETURN s.version;
END
$f$;

-- Para coordinacion: a quien hay que citar y las citaciones hechas. Rector y secretaria ven; solo coordinacion cambia.
CREATE OR REPLACE FUNCTION public.escolar_citaciones(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_umbral smallint;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT i.umbral_citacion INTO v_umbral FROM escolar.institucion i WHERE i.id = p_institucion;
  RETURN jsonb_build_object(
    'umbral', v_umbral,
    'puede_editar', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
    'para_citar', (
      SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.novedades DESC, q.nombre), '[]'::jsonb) FROM (
        SELECT e.id AS estudiante, e.apellidos || ' ' || e.nombres AS nombre,
               (SELECT g.grado FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id WHERE m.estudiante_id = e.id AND m.estado = 'activa' LIMIT 1) AS grado,
               (SELECT g.letra FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id WHERE m.estudiante_id = e.id AND m.estado = 'activa' LIMIT 1) AS letra,
               count(*) AS novedades, count(*) FILTER (WHERE a.estado = 'falto') AS faltas, count(*) FILTER (WHERE a.estado = 'retardo') AS retardos,
               count(*) FILTER (WHERE a.estado = 'evasion') AS evasiones, max(s.fecha) AS ultima
        FROM escolar.asistencia a JOIN escolar.sesion_clase s ON s.id = a.sesion_id JOIN escolar.persona e ON e.id = a.estudiante_id
        WHERE e.institucion_id = p_institucion AND a.estado <> 'asistio' AND a.justificacion IS NULL AND a.citacion_id IS NULL
        GROUP BY e.id HAVING count(*) >= v_umbral
      ) q),
    'citaciones', (
      SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.creada_en DESC), '[]'::jsonb) FROM (
        SELECT c.id, c.estudiante_id AS estudiante, e.apellidos || ' ' || e.nombres AS nombre, c.motivo, c.novedades, c.fecha_cita, c.estado, c.observaciones, c.creada_en
        FROM escolar.citacion c JOIN escolar.persona e ON e.id = c.estudiante_id
        WHERE c.institucion_id = p_institucion ORDER BY c.creada_en DESC LIMIT 200
      ) q));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_novedades_estudiante(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = p_estudiante AND escolar.tiene_rol(e.institucion_id, ARRAY['rector', 'coordinador', 'secretaria'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.fecha DESC, q.hora DESC), '[]'::jsonb) FROM (
      SELECT a.sesion_id AS sesion, s.fecha, s.hora, sub.nombre AS asignatura, a.estado, a.justificacion, a.justificacion_nota AS nota, a.citacion_id IS NOT NULL AS citada
      FROM escolar.asistencia a JOIN escolar.sesion_clase s ON s.id = a.sesion_id JOIN escolar.asignacion x ON x.id = s.asignacion_id JOIN escolar.asignatura sub ON sub.id = x.asignatura_id
      WHERE a.estudiante_id = p_estudiante AND a.estado <> 'asistio'
      ORDER BY s.fecha DESC, s.hora DESC LIMIT 100
    ) q);
END
$f$;

-- p_tipo NULL quita la justificacion.
CREATE OR REPLACE FUNCTION public.escolar_justificar(p_sesion uuid, p_estudiante uuid, p_tipo text, p_nota text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = p_estudiante AND escolar.tiene_rol(e.institucion_id, ARRAY['coordinador', 'secretaria'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  UPDATE escolar.asistencia a SET justificacion = p_tipo, justificacion_nota = CASE WHEN p_tipo IS NULL THEN '' ELSE left(coalesce(p_nota, ''), 500) END,
    justificada_por = (SELECT auth.uid()), justificada_en = now()
  WHERE a.sesion_id = p_sesion AND a.estudiante_id = p_estudiante AND a.estado <> 'asistio';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'novedad_no_existe' USING ERRCODE = '22023';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_citar(p_estudiante uuid, p_motivo text, p_fecha_cita timestamptz DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_id uuid;
  v_n integer;
BEGIN
  SELECT e.institucion_id INTO v_institucion FROM escolar.persona e WHERE e.id = p_estudiante FOR UPDATE;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_motivo, ''))) NOT BETWEEN 1 AND 500 THEN
    RAISE EXCEPTION 'motivo_invalido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.citacion (institucion_id, estudiante_id, motivo, fecha_cita, creada_por)
  VALUES (v_institucion, p_estudiante, btrim(p_motivo), p_fecha_cita, (SELECT auth.uid())) RETURNING id INTO v_id;
  UPDATE escolar.asistencia a SET citacion_id = v_id
  WHERE a.estudiante_id = p_estudiante AND a.estado <> 'asistio' AND a.justificacion IS NULL AND a.citacion_id IS NULL;
  GET DIAGNOSTICS v_n = ROW_COUNT;
  UPDATE escolar.citacion c SET novedades = v_n WHERE c.id = v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_actualizar_citacion(p_citacion uuid, p_estado text, p_fecha_cita timestamptz, p_observaciones text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  c escolar.citacion%ROWTYPE;
BEGIN
  SELECT * INTO c FROM escolar.citacion x WHERE x.id = p_citacion FOR UPDATE;
  IF c.id IS NULL OR NOT escolar.tiene_rol(c.institucion_id, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF c.estado = 'anulada' THEN
    RAISE EXCEPTION 'citacion_anulada' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.citacion x SET estado = p_estado, fecha_cita = p_fecha_cita, observaciones = left(coalesce(p_observaciones, ''), 1000),
    actualizada_por = (SELECT auth.uid()), actualizada_en = now() WHERE x.id = p_citacion;
  -- Anular devuelve sus novedades a la lista «para citar».
  IF p_estado = 'anulada' THEN
    UPDATE escolar.asistencia a SET citacion_id = NULL WHERE a.estudiante_id = c.estudiante_id AND a.citacion_id = p_citacion;
  END IF;
END
$f$;

REVOKE ALL ON FUNCTION escolar.tiene_rol(uuid, text[]) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.escolar_asistencia(uuid, date, smallint)', 'public.escolar_guardar_asistencia(uuid, date, smallint, jsonb, integer)',
    'public.escolar_citaciones(uuid)', 'public.escolar_novedades_estudiante(uuid)', 'public.escolar_justificar(uuid, uuid, text, text)',
    'public.escolar_citar(uuid, text, timestamptz)', 'public.escolar_actualizar_citacion(uuid, text, timestamptz, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
