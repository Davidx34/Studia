-- 115: control academico — crear y retirar estudiantes y docentes, importar desde Excel, y administrar quien entra y con que rol. Sobre 106-114.
-- Solo coordinacion (y secretaria para estudiantes). Nada se borra: un estudiante retirado conserva sus notas, asistencia e historia.
-- Vincular una cuenta a una persona o dar un rol se hace por correo de una cuenta que YA existe en Stud.ia; no se crean cuentas ni contraseñas.
-- Para deshacer: DROP FUNCTION public.escolar_crear_estudiante(uuid, smallint, text, jsonb), public.escolar_importar_estudiantes(uuid, jsonb), public.escolar_retirar_estudiante(uuid, text),
--   public.escolar_cambiar_grupo(uuid, smallint, text), public.escolar_crear_docente(uuid, text, text), public.escolar_accesos(uuid), public.escolar_vincular_docente(uuid, text),
--   public.escolar_dar_rol(uuid, text, text), public.escolar_quitar_rol(uuid, uuid, text), public.escolar_guardar_asignatura(uuid, text), escolar.asegurar_grupo(uuid, smallint, text), escolar.insertar_estudiante(uuid, uuid, jsonb);
--   ALTER TABLE escolar.matricula DROP COLUMN retiro_motivo, DROP COLUMN retiro_en;

ALTER TABLE escolar.matricula ADD COLUMN IF NOT EXISTS retiro_motivo text;
ALTER TABLE escolar.matricula ADD COLUMN IF NOT EXISTS retiro_en timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS idx_persona_documento ON escolar.persona(institucion_id, documento) WHERE documento IS NOT NULL;

-- El curso del año activo; si no existe se crea con todas las asignaturas del colegio (sin docente).
CREATE OR REPLACE FUNCTION escolar.asegurar_grupo(p_institucion uuid, p_grado smallint, p_letra text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
  v_id uuid;
BEGIN
  IF p_grado NOT BETWEEN 0 AND 11 OR p_letra !~ '^[A-Z]$' THEN
    RAISE EXCEPTION 'curso_invalido' USING ERRCODE = '22023';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.anio_lectivo al WHERE al.institucion_id = p_institucion AND al.activo;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'sin_anio_activo' USING ERRCODE = '22023';
  END IF;
  SELECT g.id INTO v_id FROM escolar.grupo g WHERE g.anio_id = v_anio AND g.grado = p_grado AND g.letra = p_letra;
  IF v_id IS NULL THEN
    INSERT INTO escolar.grupo (anio_id, grado, letra) VALUES (v_anio, p_grado, p_letra) RETURNING id INTO v_id;
    INSERT INTO escolar.asignacion (grupo_id, asignatura_id) SELECT v_id, a.id FROM escolar.asignatura a WHERE a.institucion_id = p_institucion;
  END IF;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION escolar.insertar_estudiante(p_institucion uuid, p_grupo uuid, p_d jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
BEGIN
  IF length(btrim(coalesce(p_d->>'nombres', ''))) NOT BETWEEN 2 AND 80 OR length(btrim(coalesce(p_d->>'apellidos', ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'nombre_invalido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.persona (institucion_id, nombres, apellidos, documento, fecha_nacimiento)
  VALUES (p_institucion, btrim(p_d->>'nombres'), btrim(p_d->>'apellidos'), nullif(btrim(coalesce(p_d->>'documento', '')), ''), nullif(p_d->>'fecha_nacimiento', '')::date)
  RETURNING id INTO v_id;
  INSERT INTO escolar.matricula (grupo_id, estudiante_id) VALUES (p_grupo, v_id);
  IF length(btrim(coalesce(p_d->>'acudiente', ''))) >= 3 THEN
    INSERT INTO escolar.acudiente (estudiante_id, nombre, parentesco, telefono, correo, principal)
    VALUES (v_id, btrim(p_d->>'acudiente'), left(coalesce(p_d->>'parentesco', ''), 40), left(coalesce(p_d->>'telefono', ''), 30), left(coalesce(p_d->>'correo', ''), 120), true);
  END IF;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_crear_estudiante(p_institucion uuid, p_grado smallint, p_letra text, p_datos jsonb) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN escolar.insertar_estudiante(p_institucion, escolar.asegurar_grupo(p_institucion, p_grado, p_letra), p_datos);
END
$f$;

-- p_filas: [{grado, letra, apellidos, nombres, documento, fecha_nacimiento, acudiente, parentesco, telefono, correo}]. Todo o nada, salvo los repetidos por documento, que se omiten y se informan.
CREATE OR REPLACE FUNCTION public.escolar_importar_estudiantes(p_institucion uuid, p_filas jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  f jsonb;
  i integer := 0;
  v_creados integer := 0;
  v_omitidos jsonb := '[]'::jsonb;
  v_doc text;
  v_vistos text[] := '{}';
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_filas) IS DISTINCT FROM 'array' OR jsonb_array_length(p_filas) NOT BETWEEN 1 AND 1500 THEN
    RAISE EXCEPTION 'filas_invalidas' USING ERRCODE = '22023';
  END IF;
  FOR f IN SELECT * FROM jsonb_array_elements(p_filas) LOOP
    i := i + 1;
    v_doc := nullif(btrim(coalesce(f->>'documento', '')), '');
    IF v_doc IS NOT NULL AND (v_doc = ANY (v_vistos) OR EXISTS (SELECT 1 FROM escolar.persona p WHERE p.institucion_id = p_institucion AND p.documento = v_doc)) THEN
      v_omitidos := v_omitidos || jsonb_build_object('fila', i, 'motivo', 'documento repetido');
      CONTINUE;
    END IF;
    IF v_doc IS NOT NULL THEN
      v_vistos := v_vistos || v_doc;
    END IF;
    BEGIN
      PERFORM escolar.insertar_estudiante(p_institucion, escolar.asegurar_grupo(p_institucion, (f->>'grado')::smallint, upper(coalesce(f->>'letra', ''))), f);
    EXCEPTION WHEN invalid_parameter_value OR data_exception OR check_violation THEN
      -- Una fila mala frena todo, diciendo cual es.
      RAISE EXCEPTION 'fila_%_invalida', i USING ERRCODE = '22023';
    END;
    v_creados := v_creados + 1;
  END LOOP;
  RETURN jsonb_build_object('creados', v_creados, 'omitidos', v_omitidos);
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_retirar_estudiante(p_estudiante uuid, p_motivo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
BEGIN
  SELECT x.institucion_id INTO v_institucion FROM escolar.persona x WHERE x.id = p_estudiante;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_motivo, ''))) NOT BETWEEN 3 AND 300 THEN
    RAISE EXCEPTION 'motivo_invalido' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.matricula m SET estado = 'retirada', retiro_motivo = btrim(p_motivo), retiro_en = now() WHERE m.estudiante_id = p_estudiante AND m.estado = 'activa';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_matricula' USING ERRCODE = '22023';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_cambiar_grupo(p_estudiante uuid, p_grado smallint, p_letra text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_nuevo uuid;
BEGIN
  SELECT x.institucion_id INTO v_institucion FROM escolar.persona x WHERE x.id = p_estudiante;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_nuevo := escolar.asegurar_grupo(v_institucion, p_grado, p_letra);
  IF EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.estudiante_id = p_estudiante AND m.grupo_id = v_nuevo AND m.estado = 'activa') THEN
    RAISE EXCEPTION 'ya_esta_en_el_curso' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.matricula m SET estado = 'retirada', retiro_motivo = 'Cambio de curso', retiro_en = now() WHERE m.estudiante_id = p_estudiante AND m.estado = 'activa';
  INSERT INTO escolar.matricula (grupo_id, estudiante_id) VALUES (v_nuevo, p_estudiante)
  ON CONFLICT (grupo_id, estudiante_id) DO UPDATE SET estado = 'activa', retiro_motivo = NULL, retiro_en = NULL;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_crear_docente(p_institucion uuid, p_nombres text, p_apellidos text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_nombres, ''))) NOT BETWEEN 2 AND 80 OR length(btrim(coalesce(p_apellidos, ''))) NOT BETWEEN 2 AND 80 THEN
    RAISE EXCEPTION 'nombre_invalido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.persona (institucion_id, nombres, apellidos) VALUES (p_institucion, btrim(p_nombres), btrim(p_apellidos)) RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_guardar_asignatura(p_institucion uuid, p_nombre text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_id uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_nombre, ''))) NOT BETWEEN 3 AND 60 THEN
    RAISE EXCEPTION 'nombre_invalido' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.asignatura (institucion_id, nombre, orden) VALUES (p_institucion, btrim(p_nombre), coalesce((SELECT max(a.orden) FROM escolar.asignatura a WHERE a.institucion_id = p_institucion), 0) + 1)
  ON CONFLICT (institucion_id, nombre) DO NOTHING RETURNING id INTO v_id;
  IF v_id IS NOT NULL THEN
    INSERT INTO escolar.asignacion (grupo_id, asignatura_id) SELECT g.id, v_id FROM escolar.grupo g JOIN escolar.anio_lectivo al ON al.id = g.anio_id WHERE al.institucion_id = p_institucion;
  END IF;
END
$f$;

-- Quien entra y con que rol, y los docentes registrados con su cuenta (si ya la tienen).
CREATE OR REPLACE FUNCTION public.escolar_accesos(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_editar', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
    'miembros', (SELECT coalesce(jsonb_agg(jsonb_build_object('usuario', m.usuario_id, 'nombre', p.full_name, 'correo', p.email, 'rol', m.rol) ORDER BY p.full_name, m.rol), '[]'::jsonb)
                 FROM escolar.membresia m JOIN public.profiles p ON p.id = m.usuario_id WHERE m.institucion_id = p_institucion),
    'docentes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'nombre', d.apellidos || ' ' || d.nombres, 'con_cuenta', d.usuario_id IS NOT NULL,
                   'cursos', (SELECT count(*) FROM escolar.asignacion s WHERE s.docente_id = d.id)) ORDER BY d.apellidos, d.nombres), '[]'::jsonb)
                 FROM escolar.persona d WHERE d.institucion_id = p_institucion AND (d.usuario_id IS NOT NULL OR EXISTS (SELECT 1 FROM escolar.asignacion s WHERE s.docente_id = d.id)
                   OR NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.estudiante_id = d.id))));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_vincular_docente(p_persona uuid, p_correo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_usuario uuid;
BEGIN
  SELECT x.institucion_id INTO v_institucion FROM escolar.persona x WHERE x.id = p_persona AND NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.estudiante_id = x.id);
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.id INTO v_usuario FROM public.profiles p WHERE lower(p.email) = lower(btrim(coalesce(p_correo, '')));
  IF v_usuario IS NULL OR EXISTS (SELECT 1 FROM escolar.persona o WHERE o.institucion_id = v_institucion AND o.usuario_id = v_usuario AND o.id <> p_persona) THEN
    -- La misma respuesta para «no existe» y «ya esta vinculada»: no se usa para averiguar cuentas.
    RAISE EXCEPTION 'cuenta_no_disponible' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.persona x SET usuario_id = v_usuario WHERE x.id = p_persona;
  INSERT INTO escolar.membresia (institucion_id, usuario_id, rol) VALUES (v_institucion, v_usuario, 'docente') ON CONFLICT DO NOTHING;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_dar_rol(p_institucion uuid, p_correo text, p_rol text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_usuario uuid;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) OR p_rol NOT IN ('rector', 'coordinador', 'secretaria', 'orientador') THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.id INTO v_usuario FROM public.profiles p WHERE lower(p.email) = lower(btrim(coalesce(p_correo, ''))) AND p.role = 'teacher';
  IF v_usuario IS NULL THEN
    RAISE EXCEPTION 'cuenta_no_disponible' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.membresia (institucion_id, usuario_id, rol) VALUES (p_institucion, v_usuario, p_rol) ON CONFLICT DO NOTHING;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_quitar_rol(p_institucion uuid, p_usuario uuid, p_rol text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  -- Siempre debe quedar al menos una persona con coordinacion.
  IF p_rol = 'coordinador' AND (SELECT count(*) FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.rol = 'coordinador') <= 1 THEN
    RAISE EXCEPTION 'ultimo_coordinador' USING ERRCODE = '22023';
  END IF;
  DELETE FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = p_usuario AND m.rol = p_rol;
END
$f$;

REVOKE ALL ON FUNCTION escolar.asegurar_grupo(uuid, smallint, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.insertar_estudiante(uuid, uuid, jsonb) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY[
    'public.escolar_crear_estudiante(uuid, smallint, text, jsonb)', 'public.escolar_importar_estudiantes(uuid, jsonb)', 'public.escolar_retirar_estudiante(uuid, text)',
    'public.escolar_cambiar_grupo(uuid, smallint, text)', 'public.escolar_crear_docente(uuid, text, text)', 'public.escolar_guardar_asignatura(uuid, text)',
    'public.escolar_accesos(uuid)', 'public.escolar_vincular_docente(uuid, text)', 'public.escolar_dar_rol(uuid, text, text)', 'public.escolar_quitar_rol(uuid, uuid, text)'
  ] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
