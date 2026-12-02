-- 125: control academico — secretaria: certificados y constancias, directorio y bandeja de pendientes. Sobre 106-124.
--   Certificados con numero consecutivo por ano. Los datos se COPIAN al emitirlos (lo que se imprimio es lo que quedo); no se editan ni se borran: se anulan con motivo.
--   Emiten y anulan rectoria y secretaria. Constancia de estudio (matricula activa), certificado de notas (periodos cerrados) y constancia de retiro.
--   Directorio: rectoria, secretaria y coordinacion ven personal y contactos de las familias; el docente solo el personal.
-- Para deshacer: DROP FUNCTION public.escolar_certificados(uuid), public.escolar_emitir_certificado(uuid, text), public.escolar_anular_certificado(uuid, text),
--   public.escolar_directorio(uuid), public.escolar_pendientes(uuid); DROP TABLE escolar.certificado.

CREATE TABLE IF NOT EXISTS escolar.certificado (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('estudio', 'notas', 'retiro')),
  anio integer NOT NULL,
  consecutivo integer NOT NULL CHECK (consecutivo > 0),
  datos jsonb NOT NULL,
  emitido_por uuid NOT NULL,
  emitido_en timestamptz NOT NULL DEFAULT now(),
  anulado_en timestamptz,
  anulado_por uuid,
  motivo_anulacion text NOT NULL DEFAULT '' CHECK (length(motivo_anulacion) <= 500),
  UNIQUE (institucion_id, anio, consecutivo)
);
CREATE INDEX IF NOT EXISTS idx_certificado_institucion ON escolar.certificado(institucion_id, emitido_en DESC);
ALTER TABLE escolar.certificado ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.escolar_certificados(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_emitir', escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria']),
    'estudiantes', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.nombre), '[]'::jsonb) FROM (
      SELECT DISTINCT ON (e.id) e.id, e.apellidos || ' ' || e.nombres AS nombre, g.grado::text || g.letra AS grupo, m.estado
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
      WHERE al.institucion_id = p_institucion ORDER BY e.id, (m.estado = 'activa') DESC, m.desde DESC) q),
    'certificados', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.emitido_en DESC), '[]'::jsonb) FROM (
      SELECT c.id, c.tipo, c.anio, c.consecutivo, c.datos, c.emitido_en, c.anulado_en, c.motivo_anulacion, (SELECT p.full_name FROM public.profiles p WHERE p.id = c.emitido_por) AS emitio
      FROM escolar.certificado c WHERE c.institucion_id = p_institucion ORDER BY c.emitido_en DESC LIMIT 100) q));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_emitir_certificado(p_estudiante uuid, p_tipo text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
  v record;
  v_periodos jsonb := '[]'::jsonb;
  v_ids uuid[];
  v_num integer;
  v_id uuid;
BEGIN
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  IF v_inst IS NULL OR NOT escolar.tiene_rol(v_inst, ARRAY['rector', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_tipo NOT IN ('estudio', 'notas', 'retiro') THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  SELECT e.nombres || ' ' || e.apellidos AS nombre, e.documento, g.id AS grupo_id, g.grado, g.letra, al.id AS anio_id, al.anio, m.estado, m.desde, m.retiro_en
    INTO v FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
    WHERE m.estudiante_id = p_estudiante ORDER BY (m.estado = 'activa') DESC, m.desde DESC LIMIT 1;
  IF NOT FOUND OR (p_tipo IN ('estudio', 'notas') AND v.estado <> 'activa') OR (p_tipo = 'retiro' AND v.estado <> 'retirada') THEN
    RAISE EXCEPTION 'no_corresponde' USING ERRCODE = '22023';
  END IF;
  IF p_tipo = 'notas' THEN
    SELECT array_agg(s.id) INTO v_ids FROM escolar.asignacion s WHERE s.grupo_id = v.grupo_id;
    SELECT coalesce(jsonb_agg(q.fila ORDER BY q.numero), '[]'::jsonb) INTO v_periodos FROM (
      SELECT p.numero, jsonb_build_object('nombre', p.nombre, 'materias', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('asignatura', sub.nombre, 'valor', d.valor, 'nivel', (SELECT n.nombre FROM escolar.nivel_desempeno n WHERE n.institucion_id = v_inst AND n.desde <= d.valor ORDER BY n.desde DESC LIMIT 1)) ORDER BY sub.orden, sub.nombre), '[]'::jsonb)
        FROM escolar.definitivas_periodo(p.id, coalesce(v_ids, ARRAY[]::uuid[])) d JOIN escolar.asignacion s ON s.id = d.asignacion_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE d.estudiante_id = p_estudiante)) AS fila
      FROM escolar.periodo p WHERE p.anio_id = v.anio_id AND p.cerrado) q WHERE jsonb_array_length(q.fila->'materias') > 0;
    IF jsonb_array_length(v_periodos) = 0 THEN
      RAISE EXCEPTION 'sin_periodos_cerrados' USING ERRCODE = '22023';
    END IF;
  END IF;
  -- Un consecutivo por colegio y ano, sin huecos ni repetidos aunque dos personas emitan a la vez.
  PERFORM pg_advisory_xact_lock(hashtext('certificado:' || v_inst::text || ':' || v.anio::text));
  SELECT coalesce(max(c.consecutivo), 0) + 1 INTO v_num FROM escolar.certificado c WHERE c.institucion_id = v_inst AND c.anio = v.anio;
  INSERT INTO escolar.certificado (institucion_id, estudiante_id, tipo, anio, consecutivo, datos, emitido_por)
  VALUES (v_inst, p_estudiante, p_tipo, v.anio, v_num, jsonb_build_object('estudiante', v.nombre, 'documento', v.documento, 'grado', v.grado, 'letra', v.letra, 'anio', v.anio,
          'institucion', (SELECT i.nombre FROM escolar.institucion i WHERE i.id = v_inst), 'desde', v.desde, 'retiro_en', v.retiro_en, 'periodos', v_periodos), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_anular_certificado(p_certificado uuid, p_motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF length(btrim(coalesce(p_motivo, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.certificado c SET anulado_en = now(), anulado_por = (SELECT auth.uid()), motivo_anulacion = btrim(p_motivo)
  WHERE c.id = p_certificado AND c.anulado_en IS NULL AND escolar.tiene_rol(c.institucion_id, ARRAY['rector', 'secretaria']);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_directorio(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_admin boolean;
BEGIN
  v_admin := escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria', 'coordinador']);
  IF NOT (v_admin OR escolar.tiene_rol(p_institucion, ARRAY['docente', 'orientador'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'personal', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.nombre), '[]'::jsonb) FROM (
      SELECT p.full_name AS nombre, p.email AS correo, array_agg(m.rol ORDER BY m.rol) AS roles
      FROM escolar.membresia m JOIN public.profiles p ON p.id = m.usuario_id WHERE m.institucion_id = p_institucion GROUP BY p.id, p.full_name, p.email) q),
    'estudiantes', CASE WHEN v_admin THEN (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado, q.letra, q.nombre), '[]'::jsonb) FROM (
      SELECT e.apellidos || ' ' || e.nombres AS nombre, g.grado, g.letra, a.nombre AS acudiente, a.parentesco, a.telefono, a.correo
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
      LEFT JOIN LATERAL (SELECT x.nombre, x.parentesco, x.telefono, x.correo FROM escolar.acudiente x WHERE x.estudiante_id = e.id AND x.anulado_en IS NULL ORDER BY x.principal DESC, x.nombre LIMIT 1) a ON true
      WHERE al.institucion_id = p_institucion AND m.estado = 'activa') q) ELSE '[]'::jsonb END);
END
$f$;

-- Lo que esta esperando a alguien.
CREATE OR REPLACE FUNCTION public.escolar_pendientes(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH activos AS (
      SELECT e.id, e.documento FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id
      JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo WHERE al.institucion_id = p_institucion AND m.estado = 'activa'
    )
    SELECT jsonb_build_object(
      'permisos', (SELECT count(*) FROM escolar.permiso p WHERE p.institucion_id = p_institucion AND p.estado = 'pendiente'),
      'pqr_abiertas', (SELECT count(*) FROM escolar.pqr q WHERE q.institucion_id = p_institucion AND q.estado IN ('recibida', 'en_tramite')),
      'pqr_vencidas', (SELECT count(*) FROM escolar.pqr q WHERE q.institucion_id = p_institucion AND q.estado IN ('recibida', 'en_tramite') AND q.vence < v_hoy),
      'citaciones_sin_respuesta', (SELECT count(*) FROM escolar.citacion c WHERE c.institucion_id = p_institucion AND c.estado = 'pendiente' AND c.confirmacion IS NULL),
      'citaciones_no_pueden', (SELECT count(*) FROM escolar.citacion c WHERE c.institucion_id = p_institucion AND c.estado = 'pendiente' AND c.confirmacion = 'no_puedo'),
      'sin_acudiente', (SELECT count(*) FROM activos a WHERE NOT EXISTS (SELECT 1 FROM escolar.acudiente x WHERE x.estudiante_id = a.id AND x.anulado_en IS NULL)),
      'sin_documento', (SELECT count(*) FROM activos a WHERE coalesce(btrim(a.documento), '') = ''),
      'cursos_sin_docente', (SELECT count(*) FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
                             WHERE al.institucion_id = p_institucion AND s.docente_id IS NULL)));
END
$f$;

DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_certificados(uuid)', 'public.escolar_emitir_certificado(uuid, text)', 'public.escolar_anular_certificado(uuid, text)', 'public.escolar_directorio(uuid)', 'public.escolar_pendientes(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
