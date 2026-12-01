-- 119: control academico — ajustes de inclusion (ajustes razonables). Informacion sensible de menores. Sobre 106-118.
--   Dos niveles, a proposito:
--   1) AJUSTES (que se le hace al estudiante en el aula: mas tiempo, otro formato, ubicacion...): los ven rectoria, coordinacion, orientacion y los docentes que le dan clase.
--      Los crean y los finalizan rectoria, coordinacion y orientacion. No se editan ni se borran: se finaliza uno y se crea otro (queda el rastro).
--   2) NOTA RESERVADA (diagnostico o contexto): SOLO orientacion; cada lectura y escritura queda registrada. Los docentes nunca la ven.
--   Los docentes ven el ajuste, no el motivo. Nada de esto se muestra a otros estudiantes ni se escribe en notas: es un recordatorio para quien evalua.
-- Para deshacer: DROP FUNCTION public.escolar_inclusion(uuid), public.escolar_crear_ajuste(uuid, jsonb), public.escolar_finalizar_ajuste(uuid), public.escolar_ajustes_curso(uuid),
--   public.escolar_reservada_leer(uuid), public.escolar_reservada_guardar(uuid, text); DROP TABLE escolar.acceso_inclusion, escolar.inclusion_reservada, escolar.ajuste_inclusion.

CREATE TABLE IF NOT EXISTS escolar.ajuste_inclusion (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('tiempo', 'formato', 'ubicacion', 'evaluacion', 'apoyo', 'acceso', 'comunicacion', 'otro')),
  descripcion text NOT NULL CHECK (length(btrim(descripcion)) BETWEEN 5 AND 500),
  desde date NOT NULL DEFAULT ((now() AT TIME ZONE 'America/Bogota')::date),
  hasta date,
  con_familia boolean NOT NULL DEFAULT false,
  creado_por uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  finalizado_en timestamptz,
  finalizado_por uuid,
  CHECK (hasta IS NULL OR hasta >= desde)
);
CREATE INDEX IF NOT EXISTS idx_ajuste_inclusion_estudiante ON escolar.ajuste_inclusion(estudiante_id) WHERE finalizado_en IS NULL;
CREATE INDEX IF NOT EXISTS idx_ajuste_inclusion_institucion ON escolar.ajuste_inclusion(institucion_id) WHERE finalizado_en IS NULL;

CREATE TABLE IF NOT EXISTS escolar.inclusion_reservada (
  estudiante_id uuid PRIMARY KEY REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 1 AND 4000),
  actualizado_por uuid NOT NULL,
  actualizado_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS escolar.acceso_inclusion (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  estudiante_id uuid NOT NULL,
  usuario_id uuid NOT NULL,
  accion text NOT NULL CHECK (accion IN ('leyo', 'escribio')),
  en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE escolar.ajuste_inclusion ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.inclusion_reservada ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.acceso_inclusion ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- Quien ve y quien gestiona. Los estudiantes con algun ajuste vigente; los docentes, solo los suyos.
CREATE OR REPLACE FUNCTION public.escolar_inclusion(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_gestiona boolean;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  v_gestiona := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'orientador']);
  IF NOT (v_gestiona OR escolar.tiene_rol(p_institucion, ARRAY['docente'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_gestionar', v_gestiona,
    'es_orientador', escolar.tiene_rol(p_institucion, ARRAY['orientador']),
    'estudiantes', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.grado, q.letra, q.nombre), '[]'::jsonb) FROM (
      SELECT e.id, e.apellidos || ' ' || e.nombres AS nombre, g.grado, g.letra,
        (SELECT jsonb_agg(jsonb_build_object('id', a.id, 'tipo', a.tipo, 'descripcion', a.descripcion, 'desde', a.desde, 'hasta', a.hasta, 'con_familia', a.con_familia) ORDER BY a.creado_en)
         FROM escolar.ajuste_inclusion a WHERE a.estudiante_id = e.id AND a.finalizado_en IS NULL AND (a.hasta IS NULL OR a.hasta >= v_hoy)) AS ajustes
      FROM escolar.persona e JOIN escolar.matricula m ON m.estudiante_id = e.id AND m.estado = 'activa'
      JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
      WHERE e.institucion_id = p_institucion AND (v_gestiona OR escolar.da_clase_a(p_institucion, e.id))
        AND EXISTS (SELECT 1 FROM escolar.ajuste_inclusion a WHERE a.estudiante_id = e.id AND a.finalizado_en IS NULL AND (a.hasta IS NULL OR a.hasta >= v_hoy))) q),
    'candidatos', CASE WHEN v_gestiona THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'grado', g.grado, 'letra', g.letra) ORDER BY g.grado, g.letra, e.apellidos, e.nombres), '[]'::jsonb)
      FROM escolar.persona e JOIN escolar.matricula m ON m.estudiante_id = e.id AND m.estado = 'activa'
      JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo AND al.institucion_id = p_institucion
      WHERE e.institucion_id = p_institucion) ELSE '[]'::jsonb END);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_crear_ajuste(p_estudiante uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
  v_id uuid;
  v_desde date := coalesce(nullif(p_datos->>'desde', '')::date, (now() AT TIME ZONE 'America/Bogota')::date);
  v_hasta date := nullif(p_datos->>'hasta', '')::date;
BEGIN
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  IF v_inst IS NULL OR NOT escolar.tiene_rol(v_inst, ARRAY['rector', 'coordinador', 'orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_datos->>'tipo' NOT IN ('tiempo', 'formato', 'ubicacion', 'evaluacion', 'apoyo', 'acceso', 'comunicacion', 'otro')
     OR length(btrim(coalesce(p_datos->>'descripcion', ''))) NOT BETWEEN 5 AND 500 OR (v_hasta IS NOT NULL AND v_hasta < v_desde) THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.ajuste_inclusion (institucion_id, estudiante_id, tipo, descripcion, desde, hasta, con_familia, creado_por)
  VALUES (v_inst, p_estudiante, p_datos->>'tipo', btrim(p_datos->>'descripcion'), v_desde, v_hasta, coalesce((p_datos->>'con_familia')::boolean, false), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_finalizar_ajuste(p_ajuste uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  UPDATE escolar.ajuste_inclusion a SET finalizado_en = now(), finalizado_por = (SELECT auth.uid())
  WHERE a.id = p_ajuste AND a.finalizado_en IS NULL AND escolar.tiene_rol(a.institucion_id, ARRAY['rector', 'coordinador', 'orientador']);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

-- Para la planilla: los ajustes vigentes de los estudiantes del curso, por estudiante. Sin el motivo.
CREATE OR REPLACE FUNCTION public.escolar_ajustes_curso(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(x.estudiante_id, x.lista), '{}'::jsonb) FROM (
    SELECT a.estudiante_id, jsonb_agg(jsonb_build_object('tipo', a.tipo, 'descripcion', a.descripcion) ORDER BY a.creado_en) AS lista
    FROM escolar.ajuste_inclusion a JOIN escolar.matricula m ON m.estudiante_id = a.estudiante_id AND m.estado = 'activa' AND m.grupo_id = v.grupo_id
    WHERE a.finalizado_en IS NULL AND (a.hasta IS NULL OR a.hasta >= v_hoy) GROUP BY a.estudiante_id) x);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_reservada_leer(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
BEGIN
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  IF v_inst IS NULL OR NOT escolar.tiene_rol(v_inst, ARRAY['orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  INSERT INTO escolar.acceso_inclusion (estudiante_id, usuario_id, accion) VALUES (p_estudiante, (SELECT auth.uid()), 'leyo');
  RETURN (SELECT jsonb_build_object('texto', r.texto, 'actualizado_en', r.actualizado_en) FROM escolar.inclusion_reservada r WHERE r.estudiante_id = p_estudiante);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_reservada_guardar(p_estudiante uuid, p_texto text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
BEGIN
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  IF v_inst IS NULL OR NOT escolar.tiene_rol(v_inst, ARRAY['orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_texto, ''))) NOT BETWEEN 1 AND 4000 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.inclusion_reservada (estudiante_id, texto, actualizado_por) VALUES (p_estudiante, btrim(p_texto), (SELECT auth.uid()))
  ON CONFLICT (estudiante_id) DO UPDATE SET texto = EXCLUDED.texto, actualizado_por = EXCLUDED.actualizado_por, actualizado_en = now();
  INSERT INTO escolar.acceso_inclusion (estudiante_id, usuario_id, accion) VALUES (p_estudiante, (SELECT auth.uid()), 'escribio');
END
$f$;

DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_inclusion(uuid)', 'public.escolar_crear_ajuste(uuid, jsonb)', 'public.escolar_finalizar_ajuste(uuid)', 'public.escolar_ajustes_curso(uuid)',
                           'public.escolar_reservada_leer(uuid)', 'public.escolar_reservada_guardar(uuid, text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
