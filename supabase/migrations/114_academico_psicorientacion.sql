-- 114: control academico — psicorientacion. Informacion sensible de menores. Sobre 106-113.
--   Notas de las sesiones: SOLO orientacion (ni coordinacion ni rectoria). Cada apertura de un caso queda registrada.
--   Motivo de la remision: orientacion y quien remitio. Coordinacion y rectoria ven que existe (estudiante, estado, fecha), sin contenido.
--   Nada se borra.
-- Para deshacer: DROP FUNCTION public.escolar_orientacion(uuid), public.escolar_remitir(uuid, uuid, text), public.escolar_caso_orientacion(uuid), public.escolar_registrar_sesion(uuid, timestamptz, text, text);
--   DROP TABLE escolar.acceso_orientacion, escolar.sesion_orientacion, escolar.remision; restaurar el CHECK de escolar.membresia.rol sin 'orientador'.

ALTER TABLE escolar.membresia DROP CONSTRAINT IF EXISTS membresia_rol_check;
ALTER TABLE escolar.membresia ADD CONSTRAINT membresia_rol_check CHECK (rol IN ('rector', 'coordinador', 'docente', 'secretaria', 'orientador'));

CREATE TABLE IF NOT EXISTS escolar.remision (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 10 AND 2000),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'en_atencion', 'cerrada')),
  remitida_por uuid NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_remision_institucion ON escolar.remision(institucion_id, creada_en DESC);
CREATE TABLE IF NOT EXISTS escolar.sesion_orientacion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  remision_id uuid NOT NULL REFERENCES escolar.remision(id) ON DELETE CASCADE,
  fecha timestamptz NOT NULL,
  nota text NOT NULL CHECK (length(btrim(nota)) BETWEEN 1 AND 4000),
  registrada_por uuid NOT NULL,
  registrada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sesion_orientacion ON escolar.sesion_orientacion(remision_id);
CREATE TABLE IF NOT EXISTS escolar.acceso_orientacion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  remision_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE escolar.remision ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.sesion_orientacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.acceso_orientacion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.escolar_orientacion(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_orientador boolean;
  v_directivo boolean;
  v_docente boolean;
BEGIN
  v_orientador := escolar.tiene_rol(p_institucion, ARRAY['orientador']);
  v_directivo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']);
  v_docente := escolar.tiene_rol(p_institucion, ARRAY['docente']);
  IF NOT (v_orientador OR v_directivo OR v_docente) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'es_orientador', v_orientador,
    'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra) ORDER BY g.grado, g.letra, e.apellidos, e.nombres), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
      WHERE al.institucion_id = p_institucion AND m.estado = 'activa' AND (v_orientador OR v_directivo OR escolar.da_clase_a(p_institucion, e.id))),
    'remisiones', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.creada_en DESC), '[]'::jsonb) FROM (
      SELECT r.id, e.apellidos || ' ' || e.nombres AS estudiante, r.estado, r.creada_en,
             CASE WHEN v_orientador OR r.remitida_por = (SELECT auth.uid()) THEN r.motivo END AS motivo,
             CASE WHEN v_orientador OR v_directivo THEN (SELECT p.full_name FROM public.profiles p WHERE p.id = r.remitida_por) END AS remitida_por,
             (SELECT count(*) FROM escolar.sesion_orientacion s WHERE s.remision_id = r.id) AS sesiones
      FROM escolar.remision r JOIN escolar.persona e ON e.id = r.estudiante_id
      WHERE r.institucion_id = p_institucion AND (v_orientador OR v_directivo OR r.remitida_por = (SELECT auth.uid()))
      ORDER BY r.creada_en DESC LIMIT 200) q));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_remitir(p_institucion uuid, p_estudiante uuid, p_motivo text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['orientador', 'rector', 'coordinador', 'docente'])
     OR NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = p_estudiante AND e.institucion_id = p_institucion)
     OR NOT (escolar.tiene_rol(p_institucion, ARRAY['orientador', 'rector', 'coordinador']) OR escolar.da_clase_a(p_institucion, p_estudiante)) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  INSERT INTO escolar.remision (institucion_id, estudiante_id, motivo, remitida_por) VALUES (p_institucion, p_estudiante, btrim(p_motivo), (SELECT auth.uid())) RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

-- Abrir el contenido de un caso: solo orientacion, y queda registrado quien y cuando.
CREATE OR REPLACE FUNCTION public.escolar_caso_orientacion(p_remision uuid) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  r escolar.remision%ROWTYPE;
BEGIN
  SELECT * INTO r FROM escolar.remision x WHERE x.id = p_remision;
  IF r.id IS NULL OR NOT escolar.tiene_rol(r.institucion_id, ARRAY['orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  INSERT INTO escolar.acceso_orientacion (remision_id, usuario_id) VALUES (p_remision, (SELECT auth.uid()));
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('fecha', s.fecha, 'nota', s.nota, 'quien', (SELECT p.full_name FROM public.profiles p WHERE p.id = s.registrada_por)) ORDER BY s.fecha DESC, s.id DESC), '[]'::jsonb)
          FROM escolar.sesion_orientacion s WHERE s.remision_id = p_remision);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_registrar_sesion(p_remision uuid, p_fecha timestamptz, p_nota text, p_estado text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  r escolar.remision%ROWTYPE;
BEGIN
  SELECT * INTO r FROM escolar.remision x WHERE x.id = p_remision FOR UPDATE;
  IF r.id IS NULL OR NOT escolar.tiene_rol(r.institucion_id, ARRAY['orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_fecha IS NULL OR p_fecha > now() + interval '1 day' OR length(btrim(coalesce(p_nota, ''))) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.sesion_orientacion (remision_id, fecha, nota, registrada_por) VALUES (p_remision, p_fecha, btrim(p_nota), (SELECT auth.uid()));
  UPDATE escolar.remision x SET estado = coalesce(p_estado, 'en_atencion') WHERE x.id = p_remision;
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_orientacion(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_remitir(uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_caso_orientacion(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_registrar_sesion(uuid, timestamptz, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_orientacion(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_remitir(uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_caso_orientacion(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_registrar_sesion(uuid, timestamptz, text, text) TO authenticated;
