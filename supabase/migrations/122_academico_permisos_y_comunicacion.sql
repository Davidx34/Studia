-- 122: control academico — permisos y comunicacion de ida y vuelta. Sobre 106-121.
--   Permisos (familia -> colegio): ausencia, salida temprana, llegada tarde u otro; coordinacion aprueba o rechaza. Aprobado, justifica las novedades de esas fechas.
--   Comunicados de curso (docente o coordinacion del area -> familias y, si se quiere, estudiantes), con autorizacion opcional (si/no) que responde el acudiente.
--   Citaciones del docente a un estudiante de su curso; la familia confirma si asiste.
--   Cada quien solo lo suyo: el acudiente sobre su acudido; el docente sobre sus cursos. Nada se borra.
-- Para deshacer: DROP TRIGGER permiso_justifica ON escolar.asistencia; DROP FUNCTION escolar.permiso_justifica(), public.escolar_familia_gestiones(uuid),
--   public.escolar_familia_confirmar_citacion(uuid, text, text), public.escolar_familia_autorizar(uuid, uuid, boolean, text), public.escolar_familia_permiso_crear(uuid, jsonb),
--   public.escolar_familia_permiso_cancelar(uuid), public.escolar_permisos(uuid), public.escolar_resolver_permiso(uuid, boolean, text), public.escolar_comunicados(uuid),
--   public.escolar_publicar_comunicado(uuid, jsonb), public.escolar_retirar_comunicado(uuid), public.escolar_citar_docente(uuid, uuid, text, timestamptz), public.escolar_mis_comunicados(), public.escolar_citaciones_curso(uuid);
--   DROP TABLE escolar.autorizacion_respuesta, escolar.comunicado, escolar.permiso; ALTER TABLE escolar.citacion DROP COLUMN confirmacion, DROP COLUMN confirmacion_nota, DROP COLUMN confirmada_en, DROP COLUMN confirmada_por.

CREATE TABLE IF NOT EXISTS escolar.permiso (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('ausencia', 'salida_temprana', 'llegada_tarde', 'otro')),
  desde date NOT NULL,
  hasta date NOT NULL,
  motivo text NOT NULL CHECK (length(btrim(motivo)) BETWEEN 5 AND 1000),
  estado text NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'aprobado', 'rechazado', 'cancelado')),
  respuesta text NOT NULL DEFAULT '' CHECK (length(respuesta) <= 1000),
  solicitado_por uuid NOT NULL,
  solicitado_en timestamptz NOT NULL DEFAULT now(),
  resuelto_por uuid,
  resuelto_en timestamptz,
  CHECK (hasta >= desde AND hasta - desde <= 30)
);
CREATE INDEX IF NOT EXISTS idx_permiso_institucion ON escolar.permiso(institucion_id, solicitado_en DESC);
CREATE INDEX IF NOT EXISTS idx_permiso_estudiante ON escolar.permiso(estudiante_id);

CREATE TABLE IF NOT EXISTS escolar.comunicado (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  titulo text NOT NULL CHECK (length(btrim(titulo)) BETWEEN 3 AND 120),
  cuerpo text NOT NULL DEFAULT '' CHECK (length(cuerpo) <= 3000),
  requiere_autorizacion boolean NOT NULL DEFAULT false,
  fecha_limite date,
  para_estudiantes boolean NOT NULL DEFAULT true,
  creado_por uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  retirado_en timestamptz
);
CREATE INDEX IF NOT EXISTS idx_comunicado_asignacion ON escolar.comunicado(asignacion_id, creado_en DESC) WHERE retirado_en IS NULL;

CREATE TABLE IF NOT EXISTS escolar.autorizacion_respuesta (
  comunicado_id uuid NOT NULL REFERENCES escolar.comunicado(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  acepta boolean NOT NULL,
  nota text NOT NULL DEFAULT '' CHECK (length(nota) <= 500),
  respondido_por uuid NOT NULL,
  respondido_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comunicado_id, estudiante_id)
);

ALTER TABLE escolar.citacion ADD COLUMN IF NOT EXISTS confirmacion text CHECK (confirmacion IN ('asistire', 'no_puedo'));
ALTER TABLE escolar.citacion ADD COLUMN IF NOT EXISTS confirmacion_nota text NOT NULL DEFAULT '' CHECK (length(confirmacion_nota) <= 500);
ALTER TABLE escolar.citacion ADD COLUMN IF NOT EXISTS confirmada_en timestamptz;
ALTER TABLE escolar.citacion ADD COLUMN IF NOT EXISTS confirmada_por uuid;

ALTER TABLE escolar.permiso ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.comunicado ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.autorizacion_respuesta ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- Una novedad que cae en las fechas de un permiso aprobado nace justificada.
CREATE OR REPLACE FUNCTION escolar.permiso_justifica() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_fecha date;
  p record;
BEGIN
  IF NEW.estado = 'asistio' OR NEW.justificacion IS NOT NULL THEN
    RETURN NEW;
  END IF;
  SELECT s.fecha INTO v_fecha FROM escolar.sesion_clase s WHERE s.id = NEW.sesion_id;
  SELECT x.resuelto_por, x.resuelto_en INTO p FROM escolar.permiso x WHERE x.estudiante_id = NEW.estudiante_id AND x.estado = 'aprobado' AND v_fecha BETWEEN x.desde AND x.hasta LIMIT 1;
  IF FOUND THEN
    NEW.justificacion := 'permitida';
    NEW.justificacion_nota := 'Permiso aprobado';
    NEW.justificada_por := p.resuelto_por;
    NEW.justificada_en := p.resuelto_en;
  END IF;
  RETURN NEW;
END
$f$;
DROP TRIGGER IF EXISTS permiso_justifica ON escolar.asistencia;
CREATE TRIGGER permiso_justifica BEFORE INSERT OR UPDATE OF estado ON escolar.asistencia FOR EACH ROW EXECUTE FUNCTION escolar.permiso_justifica();

-- ===== Familia =====
CREATE OR REPLACE FUNCTION public.escolar_familia_gestiones(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_grupo uuid;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  IF NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT m.grupo_id INTO v_grupo FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
    WHERE m.estudiante_id = p_estudiante AND m.estado = 'activa' LIMIT 1;
  RETURN jsonb_build_object(
    'citaciones', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'motivo', c.motivo, 'fecha_cita', c.fecha_cita, 'estado', c.estado, 'confirmacion', c.confirmacion, 'nota', c.confirmacion_nota) ORDER BY c.creada_en DESC), '[]'::jsonb)
      FROM escolar.citacion c WHERE c.estudiante_id = p_estudiante AND c.estado <> 'anulada'),
    'comunicados', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'cuerpo', c.cuerpo, 'asignatura', sub.nombre, 'en', c.creado_en,
        'requiere_autorizacion', c.requiere_autorizacion, 'fecha_limite', c.fecha_limite, 'abierta', c.fecha_limite IS NULL OR c.fecha_limite >= v_hoy,
        'respuesta', (SELECT jsonb_build_object('acepta', r.acepta, 'nota', r.nota) FROM escolar.autorizacion_respuesta r WHERE r.comunicado_id = c.id AND r.estudiante_id = p_estudiante)) ORDER BY c.creado_en DESC), '[]'::jsonb)
      FROM escolar.comunicado c JOIN escolar.asignacion s ON s.id = c.asignacion_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE s.grupo_id = v_grupo AND c.retirado_en IS NULL),
    'permisos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'tipo', p.tipo, 'desde', p.desde, 'hasta', p.hasta, 'motivo', p.motivo, 'estado', p.estado, 'respuesta', p.respuesta) ORDER BY p.solicitado_en DESC), '[]'::jsonb)
      FROM escolar.permiso p WHERE p.estudiante_id = p_estudiante));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_familia_confirmar_citacion(p_citacion uuid, p_respuesta text, p_nota text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF p_respuesta NOT IN ('asistire', 'no_puedo') OR length(coalesce(p_nota, '')) > 500 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.citacion c SET confirmacion = p_respuesta, confirmacion_nota = btrim(coalesce(p_nota, '')), confirmada_en = now(), confirmada_por = (SELECT auth.uid())
  WHERE c.id = p_citacion AND c.estado = 'pendiente' AND escolar.es_acudiente_de(c.estudiante_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_familia_autorizar(p_comunicado uuid, p_estudiante uuid, p_acepta boolean, p_nota text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
BEGIN
  SELECT c.requiere_autorizacion, c.fecha_limite INTO v FROM escolar.comunicado c JOIN escolar.asignacion s ON s.id = c.asignacion_id
    JOIN escolar.matricula m ON m.grupo_id = s.grupo_id AND m.estudiante_id = p_estudiante AND m.estado = 'activa'
    WHERE c.id = p_comunicado AND c.retirado_en IS NULL;
  IF NOT FOUND OR NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT v.requiere_autorizacion OR p_acepta IS NULL OR length(coalesce(p_nota, '')) > 500 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF v.fecha_limite IS NOT NULL AND v.fecha_limite < (now() AT TIME ZONE 'America/Bogota')::date THEN
    RAISE EXCEPTION 'plazo_vencido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.autorizacion_respuesta (comunicado_id, estudiante_id, acepta, nota, respondido_por) VALUES (p_comunicado, p_estudiante, p_acepta, btrim(coalesce(p_nota, '')), (SELECT auth.uid()))
  ON CONFLICT (comunicado_id, estudiante_id) DO UPDATE SET acepta = EXCLUDED.acepta, nota = EXCLUDED.nota, respondido_por = EXCLUDED.respondido_por, respondido_en = now();
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_familia_permiso_crear(p_estudiante uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_desde date := nullif(p_datos->>'desde', '')::date;
  v_hasta date := coalesce(nullif(p_datos->>'hasta', '')::date, nullif(p_datos->>'desde', '')::date);
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
  v_id uuid;
BEGIN
  IF NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_datos->>'tipo' NOT IN ('ausencia', 'salida_temprana', 'llegada_tarde', 'otro') OR v_desde IS NULL OR v_hasta < v_desde OR v_hasta - v_desde > 30
     OR v_desde < v_hoy - 15 OR length(btrim(coalesce(p_datos->>'motivo', ''))) NOT BETWEEN 5 AND 1000 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM escolar.permiso x WHERE x.solicitado_por = (SELECT auth.uid()) AND x.solicitado_en > now() - interval '24 hours') >= 10 THEN
    RAISE EXCEPTION 'demasiadas' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.permiso (institucion_id, estudiante_id, tipo, desde, hasta, motivo, solicitado_por)
  SELECT e.institucion_id, e.id, p_datos->>'tipo', v_desde, v_hasta, btrim(p_datos->>'motivo'), (SELECT auth.uid()) FROM escolar.persona e WHERE e.id = p_estudiante
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_familia_permiso_cancelar(p_permiso uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  UPDATE escolar.permiso p SET estado = 'cancelado', resuelto_por = (SELECT auth.uid()), resuelto_en = now()
  WHERE p.id = p_permiso AND p.estado = 'pendiente' AND escolar.es_acudiente_de(p.estudiante_id);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

-- ===== Colegio: permisos =====
CREATE OR REPLACE FUNCTION public.escolar_permisos(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
BEGIN
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  IF NOT (v_todo OR escolar.tiene_rol(p_institucion, ARRAY['docente'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_resolver', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
    'permisos', (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY (q.estado = 'pendiente') DESC, q.solicitado_en DESC), '[]'::jsonb) FROM (
      SELECT p.id, e.apellidos || ' ' || e.nombres AS estudiante, p.tipo, p.desde, p.hasta, p.estado, p.solicitado_en,
             -- El docente ve que hay un permiso aprobado y sus fechas, no el motivo.
             CASE WHEN v_todo THEN p.motivo END AS motivo, CASE WHEN v_todo THEN p.respuesta END AS respuesta,
             (SELECT g.grado::text || g.letra FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo WHERE m.estudiante_id = e.id AND m.estado = 'activa' LIMIT 1) AS grupo
      FROM escolar.permiso p JOIN escolar.persona e ON e.id = p.estudiante_id
      WHERE p.institucion_id = p_institucion AND (v_todo OR (p.estado = 'aprobado' AND escolar.da_clase_a(p_institucion, e.id)))
      ORDER BY p.solicitado_en DESC LIMIT 200) q));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_resolver_permiso(p_permiso uuid, p_aprueba boolean, p_respuesta text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  q escolar.permiso%ROWTYPE;
BEGIN
  SELECT * INTO q FROM escolar.permiso x WHERE x.id = p_permiso FOR UPDATE;
  IF q.id IS NULL OR NOT escolar.tiene_rol(q.institucion_id, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF q.estado <> 'pendiente' THEN
    RAISE EXCEPTION 'ya_resuelto' USING ERRCODE = '22023';
  END IF;
  IF p_aprueba IS NULL OR length(coalesce(p_respuesta, '')) > 1000 OR (NOT p_aprueba AND length(btrim(coalesce(p_respuesta, ''))) < 3) THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.permiso x SET estado = CASE WHEN p_aprueba THEN 'aprobado' ELSE 'rechazado' END, respuesta = btrim(coalesce(p_respuesta, '')), resuelto_por = (SELECT auth.uid()), resuelto_en = now() WHERE x.id = p_permiso;
  IF p_aprueba THEN
    UPDATE escolar.asistencia a SET justificacion = 'permitida', justificacion_nota = 'Permiso aprobado', justificada_por = (SELECT auth.uid()), justificada_en = now()
    FROM escolar.sesion_clase s WHERE s.id = a.sesion_id AND a.estudiante_id = q.estudiante_id AND a.estado <> 'asistio' AND a.justificacion IS NULL AND s.fecha BETWEEN q.desde AND q.hasta;
  END IF;
END
$f$;

-- ===== Colegio: comunicados del curso y citaciones del docente =====
CREATE OR REPLACE FUNCTION public.escolar_comunicados(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_publicar', v.puede_editar,
    'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres) ORDER BY e.apellidos, e.nombres), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'),
    'comunicados', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'titulo', c.titulo, 'cuerpo', c.cuerpo, 'en', c.creado_en, 'requiere_autorizacion', c.requiere_autorizacion,
        'fecha_limite', c.fecha_limite, 'para_estudiantes', c.para_estudiantes,
        'respuestas', (SELECT coalesce(jsonb_agg(jsonb_build_object('estudiante', e.apellidos || ' ' || e.nombres, 'acepta', r.acepta, 'nota', r.nota) ORDER BY e.apellidos), '[]'::jsonb)
                       FROM escolar.autorizacion_respuesta r JOIN escolar.persona e ON e.id = r.estudiante_id WHERE r.comunicado_id = c.id)) ORDER BY c.creado_en DESC), '[]'::jsonb)
      FROM escolar.comunicado c WHERE c.asignacion_id = p_asignacion AND c.retirado_en IS NULL));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_publicar_comunicado(p_asignacion uuid, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_id uuid;
  v_aut boolean := coalesce((p_datos->>'requiere_autorizacion')::boolean, false);
  v_lim date := nullif(p_datos->>'fecha_limite', '')::date;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_datos->>'titulo', ''))) NOT BETWEEN 3 AND 120 OR length(coalesce(p_datos->>'cuerpo', '')) > 3000 OR (v_lim IS NOT NULL AND v_lim < (now() AT TIME ZONE 'America/Bogota')::date) THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.comunicado (institucion_id, asignacion_id, titulo, cuerpo, requiere_autorizacion, fecha_limite, para_estudiantes, creado_por)
  VALUES (v.institucion_id, p_asignacion, btrim(p_datos->>'titulo'), coalesce(p_datos->>'cuerpo', ''), v_aut, v_lim, coalesce((p_datos->>'para_estudiantes')::boolean, true), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_retirar_comunicado(p_comunicado uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  UPDATE escolar.comunicado c SET retirado_en = now()
  WHERE c.id = p_comunicado AND c.retirado_en IS NULL AND (SELECT x.puede_editar FROM escolar.permiso_asignacion(c.asignacion_id) x);
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_citar_docente(p_asignacion uuid, p_estudiante uuid, p_motivo text, p_fecha_cita timestamptz) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_id uuid;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar OR NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = p_estudiante AND m.estado = 'activa') THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_motivo, ''))) NOT BETWEEN 5 AND 500 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.citacion (institucion_id, estudiante_id, motivo, fecha_cita, creada_por) VALUES (v.institucion_id, p_estudiante, btrim(p_motivo), p_fecha_cita, (SELECT auth.uid())) RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

-- La respuesta de la familia a las citaciones: el docente ve las que el envio; rectoria, coordinacion y secretaria, todas las del curso.
CREATE OR REPLACE FUNCTION public.escolar_citaciones_curso(p_asignacion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_coord boolean;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_coord := escolar.tiene_rol(v.institucion_id, ARRAY['rector', 'coordinador', 'secretaria']);
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.creada_en DESC), '[]'::jsonb) FROM (
    SELECT c.id, e.apellidos || ' ' || e.nombres AS estudiante, c.motivo, c.fecha_cita, c.estado, c.confirmacion, c.confirmacion_nota AS nota, c.creada_en
    FROM escolar.citacion c JOIN escolar.persona e ON e.id = c.estudiante_id
    JOIN escolar.matricula m ON m.estudiante_id = c.estudiante_id AND m.grupo_id = v.grupo_id AND m.estado = 'activa'
    WHERE c.estado <> 'anulada' AND (v_coord OR c.creada_por = (SELECT auth.uid()))
    ORDER BY c.creada_en DESC LIMIT 100) q);
END
$f$;

-- ===== Estudiante =====
CREATE OR REPLACE FUNCTION public.escolar_mis_comunicados() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('titulo', c.titulo, 'cuerpo', c.cuerpo, 'asignatura', sub.nombre, 'en', c.creado_en) ORDER BY c.creado_en DESC), '[]'::jsonb)
  FROM escolar.persona e
  JOIN escolar.matricula m ON m.estudiante_id = e.id AND m.estado = 'activa'
  JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
  JOIN escolar.asignacion s ON s.grupo_id = g.id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
  JOIN escolar.comunicado c ON c.asignacion_id = s.id AND c.retirado_en IS NULL AND c.para_estudiantes
  WHERE e.usuario_id = (SELECT auth.uid())
$f$;

REVOKE ALL ON FUNCTION escolar.permiso_justifica() FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_familia_gestiones(uuid)', 'public.escolar_familia_confirmar_citacion(uuid, text, text)', 'public.escolar_familia_autorizar(uuid, uuid, boolean, text)',
    'public.escolar_familia_permiso_crear(uuid, jsonb)', 'public.escolar_familia_permiso_cancelar(uuid)', 'public.escolar_permisos(uuid)', 'public.escolar_resolver_permiso(uuid, boolean, text)',
    'public.escolar_comunicados(uuid)', 'public.escolar_publicar_comunicado(uuid, jsonb)', 'public.escolar_retirar_comunicado(uuid)', 'public.escolar_citar_docente(uuid, uuid, text, timestamptz)', 'public.escolar_mis_comunicados()', 'public.escolar_citaciones_curso(uuid)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
