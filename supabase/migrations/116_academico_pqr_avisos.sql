-- 116: control academico — PQR (peticiones, quejas, reclamos y sugerencias) y avisos con agenda. Sobre 106-115.
--   PQR: las crean rectoria, coordinacion y secretaria (a nombre de quien la presenta); las ven ellas y la persona a quien se asigna. Tienen plazo de respuesta (dias calendario, configurable) y nada se borra.
--   Avisos: los publican rectoria, coordinacion y secretaria; los ve cada rol segun su audiencia. Con fecha de evento, aparecen en la agenda.
-- Para deshacer: DROP FUNCTION public.escolar_pqr_lista(uuid), public.escolar_pqr_crear(uuid, jsonb), public.escolar_pqr_gestionar(uuid, text, text, uuid), public.escolar_pqr_detalle(uuid),
--   public.escolar_avisos(uuid), public.escolar_publicar_aviso(uuid, jsonb), public.escolar_retirar_aviso(uuid), escolar.puede_ver_pqr(uuid);
--   DROP TABLE escolar.pqr_gestion, escolar.pqr, escolar.aviso; ALTER TABLE escolar.institucion DROP COLUMN dias_pqr.

ALTER TABLE escolar.institucion ADD COLUMN IF NOT EXISTS dias_pqr smallint NOT NULL DEFAULT 15 CHECK (dias_pqr BETWEEN 1 AND 90);

CREATE TABLE IF NOT EXISTS escolar.pqr (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  tipo text NOT NULL CHECK (tipo IN ('peticion', 'queja', 'reclamo', 'sugerencia')),
  asunto text NOT NULL CHECK (length(btrim(asunto)) BETWEEN 5 AND 150),
  detalle text NOT NULL CHECK (length(btrim(detalle)) BETWEEN 10 AND 4000),
  solicitante text NOT NULL CHECK (length(btrim(solicitante)) BETWEEN 3 AND 120),
  contacto text NOT NULL DEFAULT '' CHECK (length(contacto) <= 120),
  estudiante_id uuid REFERENCES escolar.persona(id) ON DELETE SET NULL,
  estado text NOT NULL DEFAULT 'recibida' CHECK (estado IN ('recibida', 'en_tramite', 'respondida', 'cerrada')),
  asignada_a uuid,
  vence date NOT NULL,
  creada_por uuid NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pqr_institucion ON escolar.pqr(institucion_id, creada_en DESC);
CREATE INDEX IF NOT EXISTS idx_pqr_asignada ON escolar.pqr(asignada_a) WHERE asignada_a IS NOT NULL;
CREATE TABLE IF NOT EXISTS escolar.pqr_gestion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pqr_id uuid NOT NULL REFERENCES escolar.pqr(id) ON DELETE CASCADE,
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 3000),
  estado text NOT NULL,
  usuario_id uuid NOT NULL,
  en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pqr_gestion ON escolar.pqr_gestion(pqr_id);
CREATE TABLE IF NOT EXISTS escolar.aviso (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  titulo text NOT NULL CHECK (length(btrim(titulo)) BETWEEN 3 AND 120),
  cuerpo text NOT NULL DEFAULT '' CHECK (length(cuerpo) <= 3000),
  audiencia text NOT NULL DEFAULT 'todos' CHECK (audiencia IN ('todos', 'directivos')),
  fecha_evento date,
  publicado_por uuid NOT NULL,
  publicado_en timestamptz NOT NULL DEFAULT now(),
  retirado_en timestamptz
);
CREATE INDEX IF NOT EXISTS idx_aviso_institucion ON escolar.aviso(institucion_id, publicado_en DESC) WHERE retirado_en IS NULL;
ALTER TABLE escolar.pqr ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.pqr_gestion ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.aviso ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION escolar.puede_ver_pqr(p_pqr uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (SELECT 1 FROM escolar.pqr q WHERE q.id = p_pqr AND (escolar.tiene_rol(q.institucion_id, ARRAY['rector', 'coordinador', 'secretaria']) OR q.asignada_a = (SELECT auth.uid())))
$f$;

CREATE OR REPLACE FUNCTION public.escolar_pqr_lista(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  IF NOT (v_todo OR EXISTS (SELECT 1 FROM escolar.pqr q WHERE q.institucion_id = p_institucion AND q.asignada_a = (SELECT auth.uid()))) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_crear', v_todo,
    'puede_asignar', escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']),
    'dias', (SELECT i.dias_pqr FROM escolar.institucion i WHERE i.id = p_institucion),
    'responsables', CASE WHEN escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador'])
      THEN (SELECT coalesce(jsonb_agg(DISTINCT jsonb_build_object('usuario', m.usuario_id, 'nombre', p.full_name)), '[]'::jsonb) FROM escolar.membresia m JOIN public.profiles p ON p.id = m.usuario_id WHERE m.institucion_id = p_institucion) ELSE '[]'::jsonb END,
    'estudiantes', CASE WHEN v_todo THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres) ORDER BY e.apellidos, e.nombres), '[]'::jsonb)
      FROM escolar.persona e WHERE e.institucion_id = p_institucion AND EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.estudiante_id = e.id AND m.estado = 'activa')) ELSE '[]'::jsonb END,
    'pqr', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.creada_en DESC), '[]'::jsonb) FROM (
      SELECT q.id, q.tipo, q.asunto, q.estado, q.vence, q.creada_en, q.solicitante,
             (q.estado IN ('recibida', 'en_tramite') AND q.vence < v_hoy) AS vencida,
             (SELECT p.full_name FROM public.profiles p WHERE p.id = q.asignada_a) AS asignada_a,
             (q.asignada_a = (SELECT auth.uid())) AS es_mia
      FROM escolar.pqr q WHERE q.institucion_id = p_institucion AND escolar.puede_ver_pqr(q.id) ORDER BY q.creada_en DESC LIMIT 300) x));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_pqr_crear(p_institucion uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
  v_estudiante uuid := nullif(p_datos->>'estudiante', '')::uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF v_estudiante IS NOT NULL AND NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = v_estudiante AND e.institucion_id = p_institucion) THEN
    RAISE EXCEPTION 'estudiante_invalido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.pqr (institucion_id, tipo, asunto, detalle, solicitante, contacto, estudiante_id, vence, creada_por)
  VALUES (p_institucion, p_datos->>'tipo', btrim(p_datos->>'asunto'), btrim(p_datos->>'detalle'), btrim(p_datos->>'solicitante'), left(coalesce(p_datos->>'contacto', ''), 120), v_estudiante,
          (now() AT TIME ZONE 'America/Bogota')::date + (SELECT i.dias_pqr FROM escolar.institucion i WHERE i.id = p_institucion), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_pqr_detalle(p_pqr uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.puede_ver_pqr(p_pqr) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object('detalle', q.detalle, 'contacto', q.contacto,
      'estudiante', (SELECT e.apellidos || ' ' || e.nombres FROM escolar.persona e WHERE e.id = q.estudiante_id),
      'gestiones', (SELECT coalesce(jsonb_agg(jsonb_build_object('texto', g.texto, 'estado', g.estado, 'en', g.en, 'quien', (SELECT p.full_name FROM public.profiles p WHERE p.id = g.usuario_id)) ORDER BY g.id), '[]'::jsonb)
                    FROM escolar.pqr_gestion g WHERE g.pqr_id = q.id))
    FROM escolar.pqr q WHERE q.id = p_pqr);
END
$f$;

-- Anota una gestion y, si se indica, cambia el estado o asigna. Asignar: rectoria y coordinacion. Una PQR cerrada no se reabre.
CREATE OR REPLACE FUNCTION public.escolar_pqr_gestionar(p_pqr uuid, p_texto text, p_estado text, p_asignar uuid DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  q escolar.pqr%ROWTYPE;
BEGIN
  SELECT * INTO q FROM escolar.pqr x WHERE x.id = p_pqr FOR UPDATE;
  IF q.id IS NULL OR NOT escolar.puede_ver_pqr(p_pqr) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF q.estado = 'cerrada' THEN
    RAISE EXCEPTION 'pqr_cerrada' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_texto, ''))) NOT BETWEEN 1 AND 3000 OR p_estado NOT IN ('recibida', 'en_tramite', 'respondida', 'cerrada') THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF p_asignar IS NOT NULL THEN
    IF NOT escolar.tiene_rol(q.institucion_id, ARRAY['rector', 'coordinador']) OR NOT EXISTS (SELECT 1 FROM escolar.membresia m WHERE m.institucion_id = q.institucion_id AND m.usuario_id = p_asignar) THEN
      RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
    END IF;
    UPDATE escolar.pqr x SET asignada_a = p_asignar WHERE x.id = p_pqr;
  END IF;
  UPDATE escolar.pqr x SET estado = p_estado WHERE x.id = p_pqr;
  INSERT INTO escolar.pqr_gestion (pqr_id, texto, estado, usuario_id) VALUES (p_pqr, btrim(p_texto), p_estado, (SELECT auth.uid()));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_avisos(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_directivo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente', 'orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_directivo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  RETURN jsonb_build_object(
    'puede_publicar', v_directivo,
    'avisos', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.publicado_en DESC), '[]'::jsonb) FROM (
      SELECT a.id, a.titulo, a.cuerpo, a.audiencia, a.fecha_evento, a.publicado_en, (SELECT p.full_name FROM public.profiles p WHERE p.id = a.publicado_por) AS quien
      FROM escolar.aviso a WHERE a.institucion_id = p_institucion AND a.retirado_en IS NULL AND (a.audiencia = 'todos' OR v_directivo)
        AND (a.fecha_evento IS NULL OR a.fecha_evento >= (now() AT TIME ZONE 'America/Bogota')::date - 30)
      ORDER BY a.publicado_en DESC LIMIT 100) x));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_publicar_aviso(p_institucion uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  INSERT INTO escolar.aviso (institucion_id, titulo, cuerpo, audiencia, fecha_evento, publicado_por)
  VALUES (p_institucion, btrim(p_datos->>'titulo'), left(coalesce(p_datos->>'cuerpo', ''), 3000), coalesce(p_datos->>'audiencia', 'todos'), nullif(p_datos->>'fecha_evento', '')::date, (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_retirar_aviso(p_aviso uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  UPDATE escolar.aviso a SET retirado_en = now()
  WHERE a.id = p_aviso AND a.retirado_en IS NULL AND escolar.tiene_rol(a.institucion_id, ARRAY['rector', 'coordinador', 'secretaria']);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

REVOKE ALL ON FUNCTION escolar.puede_ver_pqr(uuid) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_pqr_lista(uuid)', 'public.escolar_pqr_crear(uuid, jsonb)', 'public.escolar_pqr_detalle(uuid)', 'public.escolar_pqr_gestionar(uuid, text, text, uuid)',
                           'public.escolar_avisos(uuid)', 'public.escolar_publicar_aviso(uuid, jsonb)', 'public.escolar_retirar_aviso(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
