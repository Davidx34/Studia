-- 109: control academico — observador de convivencia. Aditiva sobre 106-108.
-- Datos delicados de menores: sin acceso directo a las tablas y con reglas propias de quien ve que.
--   Coordinacion y rectoria ven todo. Quien reporta ve lo suyo. Un docente ve ademas las NO privadas de estudiantes a quienes les da clase.
--   Secretaria no ve el observador. Nada se borra: se cierra o se anula, y cada paso queda como seguimiento.
-- Para deshacer: DROP FUNCTION public.escolar_observador(uuid), public.escolar_reportar(uuid, jsonb), public.escolar_observacion(uuid), public.escolar_seguimiento(uuid, text, text),
--   escolar.puede_ver_observacion(uuid), escolar.da_clase_a(uuid, uuid);
--   DROP TABLE escolar.seguimiento, escolar.observacion_consecuencia, escolar.observacion_falta, escolar.observacion_estudiante, escolar.observacion, escolar.consecuencia, escolar.tipo_falta;

CREATE TABLE IF NOT EXISTS escolar.tipo_falta (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nivel smallint NOT NULL CHECK (nivel BETWEEN 1 AND 3),
  descripcion text NOT NULL,
  UNIQUE (institucion_id, nivel, descripcion)
);
CREATE TABLE IF NOT EXISTS escolar.consecuencia (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nivel smallint NOT NULL CHECK (nivel BETWEEN 1 AND 3),
  descripcion text NOT NULL,
  UNIQUE (institucion_id, nivel, descripcion)
);
CREATE TABLE IF NOT EXISTS escolar.observacion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nivel smallint NOT NULL CHECK (nivel BETWEEN 1 AND 3),
  ocurrida_en timestamptz NOT NULL,
  relato text NOT NULL CHECK (length(btrim(relato)) BETWEEN 10 AND 4000),
  privada boolean NOT NULL DEFAULT false,
  estado text NOT NULL DEFAULT 'abierta' CHECK (estado IN ('abierta', 'en_seguimiento', 'cerrada', 'anulada')),
  reportada_por uuid NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_observacion_institucion ON escolar.observacion(institucion_id, ocurrida_en DESC);
CREATE TABLE IF NOT EXISTS escolar.observacion_estudiante (
  observacion_id uuid NOT NULL REFERENCES escolar.observacion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  PRIMARY KEY (observacion_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_observacion_estudiante ON escolar.observacion_estudiante(estudiante_id);
CREATE TABLE IF NOT EXISTS escolar.observacion_falta (
  observacion_id uuid NOT NULL REFERENCES escolar.observacion(id) ON DELETE CASCADE,
  tipo_id uuid NOT NULL REFERENCES escolar.tipo_falta(id) ON DELETE RESTRICT,
  PRIMARY KEY (observacion_id, tipo_id)
);
CREATE TABLE IF NOT EXISTS escolar.observacion_consecuencia (
  observacion_id uuid NOT NULL REFERENCES escolar.observacion(id) ON DELETE CASCADE,
  consecuencia_id uuid NOT NULL REFERENCES escolar.consecuencia(id) ON DELETE RESTRICT,
  PRIMARY KEY (observacion_id, consecuencia_id)
);
CREATE TABLE IF NOT EXISTS escolar.seguimiento (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  observacion_id uuid NOT NULL REFERENCES escolar.observacion(id) ON DELETE CASCADE,
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 2000),
  estado text NOT NULL,
  usuario_id uuid NOT NULL,
  en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_seguimiento_observacion ON escolar.seguimiento(observacion_id);

ALTER TABLE escolar.tipo_falta ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.consecuencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.observacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.observacion_estudiante ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.observacion_falta ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.observacion_consecuencia ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.seguimiento ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- Catalogo inicial (cada colegio lo ajusta). Los tres niveles siguen las situaciones tipo I, II y III de convivencia escolar en Colombia.
INSERT INTO escolar.tipo_falta (institucion_id, nivel, descripcion)
SELECT i.id, t.nivel, t.d FROM escolar.institucion i CROSS JOIN (VALUES
  (1, 'Interrumpe el desarrollo de la clase'), (1, 'Llega tarde de forma reiterada'), (1, 'No porta el uniforme acordado'), (1, 'Usa el celular sin autorización'), (1, 'Conflicto ocasional con un compañero'),
  (2, 'Agresión verbal o física que se repite'), (2, 'Acoso escolar o ciberacoso'), (2, 'Daño intencional a bienes del colegio o de otros'), (2, 'Fraude en una evaluación'),
  (3, 'Agresión que causa daño físico grave'), (3, 'Porte de armas o sustancias prohibidas'), (3, 'Hecho que puede constituir un delito')
) AS t(nivel, d) ON CONFLICT DO NOTHING;
INSERT INTO escolar.consecuencia (institucion_id, nivel, descripcion)
SELECT i.id, t.nivel, t.d FROM escolar.institucion i CROSS JOIN (VALUES
  (1, 'Diálogo y llamado de atención'), (1, 'Compromiso escrito del estudiante'), (1, 'Informar al acudiente'),
  (2, 'Citación al acudiente'), (2, 'Acción reparadora acordada'), (2, 'Remisión a orientación escolar'), (2, 'Compromiso con seguimiento'),
  (3, 'Activar la ruta de atención integral'), (3, 'Reunión del comité de convivencia'), (3, 'Informar a la autoridad competente')
) AS t(nivel, d) ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION escolar.da_clase_a(p_institucion uuid, p_estudiante uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (
    SELECT 1 FROM escolar.persona d
    JOIN escolar.asignacion s ON s.docente_id = d.id
    JOIN escolar.matricula m ON m.grupo_id = s.grupo_id AND m.estado = 'activa' AND m.estudiante_id = p_estudiante
    WHERE d.institucion_id = p_institucion AND d.usuario_id = (SELECT auth.uid()))
$f$;

CREATE OR REPLACE FUNCTION escolar.puede_ver_observacion(p_observacion uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (
    SELECT 1 FROM escolar.observacion o
    WHERE o.id = p_observacion AND (
      escolar.tiene_rol(o.institucion_id, ARRAY['rector', 'coordinador'])
      OR (o.reportada_por = (SELECT auth.uid()) AND escolar.tiene_rol(o.institucion_id, ARRAY['docente']))
      OR (NOT o.privada AND escolar.tiene_rol(o.institucion_id, ARRAY['docente'])
          AND EXISTS (SELECT 1 FROM escolar.observacion_estudiante e WHERE e.observacion_id = o.id AND escolar.da_clase_a(o.institucion_id, e.estudiante_id)))))
$f$;

CREATE OR REPLACE FUNCTION public.escolar_observador(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']);
  RETURN jsonb_build_object(
    'puede_gestionar', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
    'tipos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'nivel', t.nivel, 'descripcion', t.descripcion) ORDER BY t.nivel, t.descripcion), '[]'::jsonb) FROM escolar.tipo_falta t WHERE t.institucion_id = p_institucion),
    'consecuencias', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nivel', c.nivel, 'descripcion', c.descripcion) ORDER BY c.nivel, c.descripcion), '[]'::jsonb) FROM escolar.consecuencia c WHERE c.institucion_id = p_institucion),
    -- Sobre quien puede reportar: coordinacion y rectoria, cualquiera; un docente, sus estudiantes.
    'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra) ORDER BY g.grado, g.letra, e.apellidos, e.nombres), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id JOIN escolar.grupo g ON g.id = m.grupo_id
      JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
      WHERE al.institucion_id = p_institucion AND m.estado = 'activa' AND (v_todo OR escolar.da_clase_a(p_institucion, e.id))),
    'observaciones', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.ocurrida_en DESC), '[]'::jsonb) FROM (
      SELECT o.id, o.nivel, o.ocurrida_en, o.estado, o.privada,
        (SELECT jsonb_agg(e.apellidos || ' ' || e.nombres ORDER BY e.apellidos) FROM escolar.observacion_estudiante oe JOIN escolar.persona e ON e.id = oe.estudiante_id WHERE oe.observacion_id = o.id) AS estudiantes,
        (SELECT jsonb_agg(t.descripcion ORDER BY t.descripcion) FROM escolar.observacion_falta f JOIN escolar.tipo_falta t ON t.id = f.tipo_id WHERE f.observacion_id = o.id) AS faltas
      FROM escolar.observacion o
      WHERE o.institucion_id = p_institucion AND (v_todo OR escolar.puede_ver_observacion(o.id))
      ORDER BY o.ocurrida_en DESC LIMIT 200) q));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_reportar(p_institucion uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
  v_id uuid;
  v_nivel smallint := (p_datos->>'nivel')::smallint;
  v_en timestamptz := (p_datos->>'ocurrida_en')::timestamptz;
  v_est uuid[] := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(coalesce(p_datos->'estudiantes', '[]')) x);
  v_tipos uuid[] := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(coalesce(p_datos->'tipos', '[]')) x);
  v_cons uuid[] := ARRAY(SELECT DISTINCT x::uuid FROM jsonb_array_elements_text(coalesce(p_datos->'consecuencias', '[]')) x);
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']);
  IF cardinality(v_est) NOT BETWEEN 1 AND 40 OR cardinality(v_tipos) NOT BETWEEN 1 AND 20 OR v_en IS NULL OR v_en > now() + interval '1 day' THEN
    RAISE EXCEPTION 'datos_incompletos' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_est) x WHERE NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = x AND e.institucion_id = p_institucion) OR NOT (v_todo OR escolar.da_clase_a(p_institucion, x))) THEN
    RAISE EXCEPTION 'estudiante_no_permitido' USING ERRCODE = '42501';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(v_tipos) x WHERE NOT EXISTS (SELECT 1 FROM escolar.tipo_falta t WHERE t.id = x AND t.institucion_id = p_institucion AND t.nivel = v_nivel))
     OR EXISTS (SELECT 1 FROM unnest(v_cons) x WHERE NOT EXISTS (SELECT 1 FROM escolar.consecuencia c WHERE c.id = x AND c.institucion_id = p_institucion AND c.nivel = v_nivel)) THEN
    RAISE EXCEPTION 'catalogo_no_coincide' USING ERRCODE = '22023';
  END IF;

  INSERT INTO escolar.observacion (institucion_id, nivel, ocurrida_en, relato, privada, reportada_por)
  VALUES (p_institucion, v_nivel, v_en, btrim(p_datos->>'relato'), coalesce((p_datos->>'privada')::boolean, false), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  INSERT INTO escolar.observacion_estudiante SELECT v_id, x FROM unnest(v_est) x;
  INSERT INTO escolar.observacion_falta SELECT v_id, x FROM unnest(v_tipos) x;
  INSERT INTO escolar.observacion_consecuencia SELECT v_id, x FROM unnest(v_cons) x;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_observacion(p_observacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.puede_ver_observacion(p_observacion) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object('relato', o.relato,
      'reportada_por', (SELECT p.full_name FROM public.profiles p WHERE p.id = o.reportada_por),
      'consecuencias', (SELECT coalesce(jsonb_agg(c.descripcion ORDER BY c.descripcion), '[]'::jsonb) FROM escolar.observacion_consecuencia oc JOIN escolar.consecuencia c ON c.id = oc.consecuencia_id WHERE oc.observacion_id = o.id),
      'seguimientos', (SELECT coalesce(jsonb_agg(jsonb_build_object('texto', s.texto, 'estado', s.estado, 'en', s.en, 'quien', (SELECT p.full_name FROM public.profiles p WHERE p.id = s.usuario_id)) ORDER BY s.id), '[]'::jsonb) FROM escolar.seguimiento s WHERE s.observacion_id = o.id))
    FROM escolar.observacion o WHERE o.id = p_observacion);
END
$f$;

-- Anota un seguimiento y, si se indica, cambia el estado. Coordinacion cambia estados; quien ve el caso puede anotar.
CREATE OR REPLACE FUNCTION public.escolar_seguimiento(p_observacion uuid, p_texto text, p_estado text DEFAULT NULL) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  o escolar.observacion%ROWTYPE;
BEGIN
  SELECT * INTO o FROM escolar.observacion x WHERE x.id = p_observacion FOR UPDATE;
  IF o.id IS NULL OR NOT escolar.puede_ver_observacion(p_observacion)
     OR (p_estado IS NOT NULL AND p_estado <> o.estado AND NOT escolar.tiene_rol(o.institucion_id, ARRAY['coordinador'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF o.estado = 'anulada' THEN
    RAISE EXCEPTION 'observacion_anulada' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_texto, ''))) NOT BETWEEN 1 AND 2000 THEN
    RAISE EXCEPTION 'texto_invalido' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.observacion x SET estado = coalesce(p_estado, x.estado) WHERE x.id = p_observacion;
  INSERT INTO escolar.seguimiento (observacion_id, texto, estado, usuario_id) VALUES (p_observacion, btrim(p_texto), coalesce(p_estado, o.estado), (SELECT auth.uid()));
END
$f$;

REVOKE ALL ON FUNCTION escolar.da_clase_a(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.puede_ver_observacion(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.escolar_observador(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_reportar(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_observacion(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_seguimiento(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_observador(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_reportar(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_observacion(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_seguimiento(uuid, text, text) TO authenticated;
