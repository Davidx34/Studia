-- 139: SOI, correo interno del colegio (no es correo electronico: todo queda dentro de la aplicacion).
--   Quien puede escribir a quien:
--     rector, coordinacion, secretaria y orientacion -> cualquiera del colegio;
--     docente -> todo el personal, y los estudiantes y acudientes de sus cursos;
--     estudiante -> sus docentes, coordinacion, orientacion y secretaria (nunca a otros estudiantes ni a familias);
--     acudiente -> los docentes de su acudido, rectoria, coordinacion, orientacion y secretaria.
--   Responder: solo quien ya esta en el hilo. Un envio a varios que incluya estudiantes o familias crea un hilo por persona,
--   para que no se vean entre si ni puedan responderse. Nada se borra de la base: la papelera es de cada buzon.
--   Las tablas no se leen directamente; solo por estas funciones.
-- Para deshacer: DROP FUNCTION public.escolar_correo_contexto(), public.escolar_correo_lista(), public.escolar_correo_hilo(uuid), public.escolar_correo_enviar(uuid[], text, text, text),
--   public.escolar_correo_responder(uuid, text), public.escolar_correo_marcar(uuid[], text), public.escolar_correo_sin_leer();
--   DROP FUNCTION escolar.correo_directorio(uuid), escolar.correo_mi_institucion(), escolar.correo_puede(text, uuid[], text, uuid[]), escolar.correo_frenar(uuid, text);
--   DROP TABLE escolar.correo_buzon, escolar.correo_mensaje, escolar.correo_hilo.

CREATE TABLE IF NOT EXISTS escolar.correo_hilo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  asunto text NOT NULL CHECK (length(btrim(asunto)) BETWEEN 1 AND 140),
  categoria text NOT NULL CHECK (categoria IN ('actividad', 'excusa', 'notas', 'cita', 'convivencia', 'permiso', 'informacion', 'otro')),
  creado_por uuid NOT NULL,
  creado_en timestamptz NOT NULL DEFAULT now(),
  ultimo_en timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS escolar.correo_mensaje (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  hilo_id uuid NOT NULL REFERENCES escolar.correo_hilo(id) ON DELETE CASCADE,
  autor uuid NOT NULL,
  cuerpo text NOT NULL CHECK (length(btrim(cuerpo)) BETWEEN 1 AND 5000),
  enviado_en timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_correo_mensaje_hilo ON escolar.correo_mensaje(hilo_id, id);
CREATE INDEX IF NOT EXISTS idx_correo_mensaje_autor ON escolar.correo_mensaje(autor, enviado_en);
CREATE TABLE IF NOT EXISTS escolar.correo_buzon (
  hilo_id uuid NOT NULL REFERENCES escolar.correo_hilo(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL,
  leido boolean NOT NULL DEFAULT false,
  destacado boolean NOT NULL DEFAULT false,
  archivado boolean NOT NULL DEFAULT false,
  papelera boolean NOT NULL DEFAULT false,
  PRIMARY KEY (hilo_id, usuario_id)
);
CREATE INDEX IF NOT EXISTS idx_correo_buzon_usuario ON escolar.correo_buzon(usuario_id);
ALTER TABLE escolar.correo_hilo ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.correo_mensaje ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.correo_buzon ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON escolar.correo_hilo, escolar.correo_mensaje, escolar.correo_buzon FROM PUBLIC, anon, authenticated;

-- Todas las cuentas del colegio con su cargo principal y sus cursos (del anio activo).
CREATE OR REPLACE FUNCTION escolar.correo_directorio(p_institucion uuid)
RETURNS TABLE (usuario uuid, nombre text, tipo text, grupos uuid[], cursos text[], asignaturas text[], areas text[], de text[])
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  WITH grupos AS (
    SELECT g.id, g.grado || '-' || g.letra AS curso FROM escolar.grupo g JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo WHERE al.institucion_id = p_institucion
  ), filas AS (
    SELECT m.usuario_id AS usuario, coalesce(nullif(btrim(p.full_name), ''), p.email) AS nombre, m.rol AS tipo, NULL::uuid AS grupo, NULL::text AS curso, NULL::text AS asignatura, NULL::text AS area, NULL::text AS de
    FROM escolar.membresia m JOIN public.profiles p ON p.id = m.usuario_id WHERE m.institucion_id = p_institucion
    UNION ALL
    SELECT d.usuario_id, d.apellidos || ' ' || d.nombres, 'docente', g.id, g.curso, sub.nombre, sub.area, NULL
    FROM escolar.asignacion s JOIN grupos g ON g.id = s.grupo_id JOIN escolar.persona d ON d.id = s.docente_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
    WHERE d.usuario_id IS NOT NULL
    UNION ALL
    SELECT e.usuario_id, e.apellidos || ' ' || e.nombres, 'estudiante', g.id, g.curso, NULL, NULL, NULL
    FROM escolar.matricula m JOIN grupos g ON g.id = m.grupo_id JOIN escolar.persona e ON e.id = m.estudiante_id
    WHERE m.estado = 'activa' AND e.usuario_id IS NOT NULL
    UNION ALL
    SELECT a.usuario_id, a.nombre, 'acudiente', g.id, g.curso, NULL, NULL, e.nombres || ' ' || e.apellidos
    FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id JOIN escolar.matricula m ON m.estudiante_id = e.id AND m.estado = 'activa' JOIN grupos g ON g.id = m.grupo_id
    WHERE a.anulado_en IS NULL AND a.usuario_id IS NOT NULL AND e.institucion_id = p_institucion
  )
  SELECT f.usuario,
    (array_agg(f.nombre ORDER BY CASE f.tipo WHEN 'acudiente' THEN 2 WHEN 'docente' THEN 1 ELSE 0 END, f.nombre))[1],
    (array_agg(f.tipo ORDER BY array_position(ARRAY['rector', 'coordinador', 'secretaria', 'orientador', 'docente', 'estudiante', 'acudiente'], f.tipo)))[1],
    coalesce(array_agg(DISTINCT f.grupo) FILTER (WHERE f.grupo IS NOT NULL), '{}'),
    coalesce(array_agg(DISTINCT f.curso) FILTER (WHERE f.curso IS NOT NULL), '{}'),
    coalesce(array_agg(DISTINCT f.asignatura) FILTER (WHERE f.asignatura IS NOT NULL), '{}'),
    coalesce(array_agg(DISTINCT f.area) FILTER (WHERE f.area IS NOT NULL), '{}'),
    coalesce(array_agg(DISTINCT f.de) FILTER (WHERE f.de IS NOT NULL), '{}')
  FROM filas f GROUP BY f.usuario
$f$;

CREATE OR REPLACE FUNCTION escolar.correo_mi_institucion() RETURNS uuid
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT x.institucion_id FROM (
    SELECT m.institucion_id, 0 AS orden FROM escolar.membresia m WHERE m.usuario_id = (SELECT auth.uid())
    UNION ALL
    SELECT p.institucion_id, 1 FROM escolar.persona p WHERE p.usuario_id = (SELECT auth.uid())
    UNION ALL
    SELECT e.institucion_id, 2 FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id WHERE a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL
  ) x ORDER BY x.orden, x.institucion_id LIMIT 1
$f$;

CREATE OR REPLACE FUNCTION escolar.correo_puede(p_mi_tipo text, p_mis_grupos uuid[], p_tipo text, p_grupos uuid[]) RETURNS boolean
LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT CASE
    WHEN p_mi_tipo IN ('rector', 'coordinador', 'secretaria', 'orientador') THEN true
    WHEN p_mi_tipo = 'docente' THEN p_tipo IN ('rector', 'coordinador', 'secretaria', 'orientador', 'docente') OR p_mis_grupos && p_grupos
    WHEN p_mi_tipo = 'estudiante' THEN p_tipo IN ('coordinador', 'secretaria', 'orientador') OR (p_tipo = 'docente' AND p_mis_grupos && p_grupos)
    WHEN p_mi_tipo = 'acudiente' THEN p_tipo IN ('rector', 'coordinador', 'secretaria', 'orientador') OR (p_tipo = 'docente' AND p_mis_grupos && p_grupos)
    ELSE false END
$f$;

-- Freno por hora, para que una cuenta no inunde los buzones. Los envios de un mismo instante cuentan como uno.
CREATE OR REPLACE FUNCTION escolar.correo_frenar(p_usuario uuid, p_tipo text) RETURNS void
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF (SELECT count(DISTINCT m.enviado_en) FROM escolar.correo_mensaje m WHERE m.autor = p_usuario AND m.enviado_en > now() - interval '1 hour')
     >= (CASE WHEN p_tipo IN ('estudiante', 'acudiente') THEN 20 ELSE 120 END) THEN
    RAISE EXCEPTION 'demasiados_envios' USING ERRCODE = '54000';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_contexto() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid := escolar.correo_mi_institucion();
  v_yo record;
BEGIN
  SELECT * INTO v_yo FROM escolar.correo_directorio(v_inst) d WHERE d.usuario = (SELECT auth.uid());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'colegio', (SELECT i.nombre FROM escolar.institucion i WHERE i.id = v_inst),
    'yo', jsonb_build_object('usuario', v_yo.usuario, 'nombre', v_yo.nombre, 'tipo', v_yo.tipo, 'cursos', v_yo.cursos),
    'contactos', (SELECT coalesce(jsonb_agg(jsonb_build_object('usuario', d.usuario, 'nombre', d.nombre, 'tipo', d.tipo, 'cursos', d.cursos, 'asignaturas', d.asignaturas, 'areas', d.areas, 'de', d.de) ORDER BY d.nombre), '[]'::jsonb)
      FROM escolar.correo_directorio(v_inst) d WHERE d.usuario <> v_yo.usuario AND escolar.correo_puede(v_yo.tipo, v_yo.grupos, d.tipo, d.grupos)));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_lista() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid := escolar.correo_mi_institucion();
BEGIN
  IF v_inst IS NULL THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH mios AS (
      SELECT h.id, h.asunto, h.categoria, h.ultimo_en, h.creado_por, b.leido, b.destacado, b.archivado, b.papelera
      FROM escolar.correo_buzon b JOIN escolar.correo_hilo h ON h.id = b.hilo_id
      WHERE b.usuario_id = (SELECT auth.uid()) AND h.institucion_id = v_inst
      ORDER BY h.ultimo_en DESC LIMIT 600
    ), gente AS (
      SELECT d.* FROM escolar.correo_directorio(v_inst) d
      WHERE d.usuario IN (SELECT b.usuario_id FROM escolar.correo_buzon b WHERE b.hilo_id IN (SELECT m.id FROM mios m))
    )
    SELECT jsonb_build_object(
      'personas', (SELECT coalesce(jsonb_object_agg(g.usuario, jsonb_build_object('usuario', g.usuario, 'nombre', g.nombre, 'tipo', g.tipo, 'cursos', g.cursos, 'asignaturas', g.asignaturas, 'areas', g.areas, 'de', g.de)), '{}'::jsonb) FROM gente g),
      'hilos', (SELECT coalesce(jsonb_agg(jsonb_build_object(
          'id', m.id, 'asunto', m.asunto, 'categoria', m.categoria, 'ultimo_en', m.ultimo_en, 'creado_por', m.creado_por,
          'leido', m.leido, 'destacado', m.destacado, 'archivado', m.archivado, 'papelera', m.papelera,
          'otros', (SELECT coalesce(jsonb_agg(b.usuario_id), '[]'::jsonb) FROM escolar.correo_buzon b WHERE b.hilo_id = m.id AND b.usuario_id <> (SELECT auth.uid())),
          'recibido', EXISTS (SELECT 1 FROM escolar.correo_mensaje x WHERE x.hilo_id = m.id AND x.autor <> (SELECT auth.uid())),
          'enviado', EXISTS (SELECT 1 FROM escolar.correo_mensaje x WHERE x.hilo_id = m.id AND x.autor = (SELECT auth.uid())),
          'mensajes', (SELECT count(*) FROM escolar.correo_mensaje x WHERE x.hilo_id = m.id),
          'extracto', (SELECT left(x.cuerpo, 160) FROM escolar.correo_mensaje x WHERE x.hilo_id = m.id ORDER BY x.id DESC LIMIT 1),
          'ultimo_autor', (SELECT x.autor FROM escolar.correo_mensaje x WHERE x.hilo_id = m.id ORDER BY x.id DESC LIMIT 1)
        ) ORDER BY m.ultimo_en DESC), '[]'::jsonb) FROM mios m)));
END
$f$;

-- Los mensajes de un hilo propio; abrirlo lo marca como leido.
CREATE OR REPLACE FUNCTION public.escolar_correo_hilo(p_hilo uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  UPDATE escolar.correo_buzon b SET leido = true WHERE b.hilo_id = p_hilo AND b.usuario_id = (SELECT auth.uid());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('autor', m.autor, 'cuerpo', m.cuerpo, 'en', m.enviado_en) ORDER BY m.id), '[]'::jsonb) FROM escolar.correo_mensaje m WHERE m.hilo_id = p_hilo);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_enviar(p_para uuid[], p_asunto text, p_categoria text, p_cuerpo text) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid := escolar.correo_mi_institucion();
  v_yo record;
  v_para uuid[];
  v_validos integer;
  v_menores boolean;
  v_destino uuid[];
  v_hilo uuid;
  v_n integer := 0;
BEGIN
  SELECT * INTO v_yo FROM escolar.correo_directorio(v_inst) d WHERE d.usuario = (SELECT auth.uid());
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_para := ARRAY(SELECT DISTINCT x FROM unnest(p_para) x WHERE x IS NOT NULL AND x <> v_yo.usuario);
  IF cardinality(v_para) = 0 OR cardinality(v_para) > (CASE WHEN v_yo.tipo IN ('estudiante', 'acudiente') THEN 5 WHEN v_yo.tipo = 'docente' THEN 200 ELSE 1000 END) THEN
    RAISE EXCEPTION 'destinatarios_invalidos' USING ERRCODE = '22023';
  END IF;
  SELECT count(*), coalesce(bool_or(d.tipo IN ('estudiante', 'acudiente')), false) INTO v_validos, v_menores
  FROM escolar.correo_directorio(v_inst) d WHERE d.usuario = ANY (v_para) AND escolar.correo_puede(v_yo.tipo, v_yo.grupos, d.tipo, d.grupos);
  IF v_validos <> cardinality(v_para) THEN
    RAISE EXCEPTION 'destinatario_no_permitido' USING ERRCODE = '42501';
  END IF;
  PERFORM escolar.correo_frenar(v_yo.usuario, v_yo.tipo);

  -- Con estudiantes o familias entre varios, cada uno recibe su propio hilo.
  FOR v_destino IN
    SELECT ARRAY[x] FROM unnest(v_para) x WHERE v_menores AND cardinality(v_para) > 1
    UNION ALL
    SELECT v_para WHERE NOT (v_menores AND cardinality(v_para) > 1)
  LOOP
    INSERT INTO escolar.correo_hilo (institucion_id, asunto, categoria, creado_por) VALUES (v_inst, btrim(p_asunto), p_categoria, v_yo.usuario) RETURNING id INTO v_hilo;
    INSERT INTO escolar.correo_mensaje (hilo_id, autor, cuerpo) VALUES (v_hilo, v_yo.usuario, btrim(p_cuerpo));
    INSERT INTO escolar.correo_buzon (hilo_id, usuario_id, leido) VALUES (v_hilo, v_yo.usuario, true);
    INSERT INTO escolar.correo_buzon (hilo_id, usuario_id) SELECT v_hilo, x FROM unnest(v_destino) x;
    v_n := v_n + 1;
  END LOOP;
  RETURN v_n;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_responder(p_hilo uuid, p_cuerpo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid := escolar.correo_mi_institucion();
  v_tipo text;
BEGIN
  SELECT d.tipo INTO v_tipo FROM escolar.correo_directorio(v_inst) d WHERE d.usuario = (SELECT auth.uid());
  IF v_tipo IS NULL OR NOT EXISTS (SELECT 1 FROM escolar.correo_buzon b JOIN escolar.correo_hilo h ON h.id = b.hilo_id
      WHERE b.hilo_id = p_hilo AND b.usuario_id = (SELECT auth.uid()) AND h.institucion_id = v_inst) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  PERFORM escolar.correo_frenar((SELECT auth.uid()), v_tipo);
  INSERT INTO escolar.correo_mensaje (hilo_id, autor, cuerpo) VALUES (p_hilo, (SELECT auth.uid()), btrim(p_cuerpo));
  UPDATE escolar.correo_hilo h SET ultimo_en = now() WHERE h.id = p_hilo;
  -- Una respuesta vuelve a poner el hilo en Recibidos de los demas.
  UPDATE escolar.correo_buzon b SET leido = (b.usuario_id = (SELECT auth.uid())), archivado = false WHERE b.hilo_id = p_hilo;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_marcar(p_hilos uuid[], p_accion text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF p_accion NOT IN ('leido', 'no_leido', 'destacar', 'quitar_destacado', 'archivar', 'desarchivar', 'papelera', 'restaurar') OR cardinality(p_hilos) > 600 THEN
    RAISE EXCEPTION 'accion_invalida' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.correo_buzon b SET
    leido = CASE p_accion WHEN 'leido' THEN true WHEN 'no_leido' THEN false ELSE b.leido END,
    destacado = CASE p_accion WHEN 'destacar' THEN true WHEN 'quitar_destacado' THEN false ELSE b.destacado END,
    archivado = CASE p_accion WHEN 'archivar' THEN true WHEN 'desarchivar' THEN false ELSE b.archivado END,
    papelera = CASE p_accion WHEN 'papelera' THEN true WHEN 'restaurar' THEN false ELSE b.papelera END
  WHERE b.usuario_id = (SELECT auth.uid()) AND b.hilo_id = ANY (p_hilos);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_correo_sin_leer() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT count(*)::integer FROM escolar.correo_buzon b WHERE b.usuario_id = (SELECT auth.uid()) AND NOT b.leido AND NOT b.papelera AND NOT b.archivado
$f$;

REVOKE ALL ON FUNCTION escolar.correo_directorio(uuid), escolar.correo_mi_institucion(), escolar.correo_puede(text, uuid[], text, uuid[]), escolar.correo_frenar(uuid, text) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_correo_contexto()', 'public.escolar_correo_lista()', 'public.escolar_correo_hilo(uuid)', 'public.escolar_correo_enviar(uuid[], text, text, text)',
    'public.escolar_correo_responder(uuid, text)', 'public.escolar_correo_marcar(uuid[], text)', 'public.escolar_correo_sin_leer()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
