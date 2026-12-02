-- 120: control academico — roles de ingreso y areas. Sobre 106-119.
--   1) Cada asignatura pertenece a un AREA (texto libre: «Ciencias Sociales», «Matematicas»...). El coordinador puede tener asignadas una o varias areas;
--      con areas asignadas solo ve y gestiona las asignaciones (curso + asignatura) de esas areas. SIN areas asignadas ve todas (como hasta ahora).
--      Todo lo que pasa por escolar.permiso_asignacion (planilla, asistencia, logros, boletines, recuperaciones, aprendizaje...) queda limitado por area.
--   2) escolar_mis_roles(): todos los roles que tiene una cuenta (personal por colegio, estudiante, acudiente), para el ingreso y el selector de rol.
--   Un coordinador con areas asignadas no puede ampliar su propio alcance: asignar areas es de rectoria o de un coordinador sin restriccion.
-- Para deshacer: restaurar escolar.permiso_asignacion y escolar_contexto (106); DROP FUNCTION escolar.coordina(uuid, uuid), public.escolar_mis_roles(), public.escolar_areas(uuid),
--   public.escolar_poner_area(uuid, text), public.escolar_asignar_areas(uuid, uuid, text[]); DROP TABLE escolar.coordinacion_area; ALTER TABLE escolar.asignatura DROP COLUMN area.

ALTER TABLE escolar.asignatura ADD COLUMN IF NOT EXISTS area text CHECK (area IS NULL OR length(btrim(area)) BETWEEN 2 AND 60);

CREATE TABLE IF NOT EXISTS escolar.coordinacion_area (
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  usuario_id uuid NOT NULL,
  area text NOT NULL CHECK (length(btrim(area)) BETWEEN 2 AND 60),
  PRIMARY KEY (institucion_id, usuario_id, area)
);
ALTER TABLE escolar.coordinacion_area ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- ¿La cuenta es coordinadora de esta asignatura? Coordinador sin areas asignadas = de todas.
CREATE OR REPLACE FUNCTION escolar.coordina(p_institucion uuid, p_asignatura uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) AND (
    NOT EXISTS (SELECT 1 FROM escolar.coordinacion_area c WHERE c.institucion_id = p_institucion AND c.usuario_id = (SELECT auth.uid()))
    OR EXISTS (SELECT 1 FROM escolar.coordinacion_area c JOIN escolar.asignatura s ON s.id = p_asignatura AND s.area = c.area
               WHERE c.institucion_id = p_institucion AND c.usuario_id = (SELECT auth.uid())))
$f$;

CREATE OR REPLACE FUNCTION escolar.permiso_asignacion(p_asignacion uuid)
RETURNS TABLE (institucion_id uuid, anio_id uuid, grupo_id uuid, puede_ver boolean, puede_editar boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  WITH a AS (
    SELECT al.institucion_id, al.id AS anio_id, g.id AS grupo_id, p.usuario_id AS docente_usuario, s.asignatura_id
    FROM escolar.asignacion s JOIN escolar.grupo g ON g.id = s.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id LEFT JOIN escolar.persona p ON p.id = s.docente_id
    WHERE s.id = p_asignacion
  ), r AS (
    SELECT a.*, coalesce(a.docente_usuario = (SELECT auth.uid()), false) AS es_su_docente,
      ARRAY(SELECT m.rol FROM escolar.membresia m WHERE m.institucion_id = a.institucion_id AND m.usuario_id = (SELECT auth.uid())) AS roles,
      escolar.coordina(a.institucion_id, a.asignatura_id) AS coordina
    FROM a
  )
  SELECT r.institucion_id, r.anio_id, r.grupo_id, r.es_su_docente OR r.roles && ARRAY['rector','secretaria'] OR r.coordina, r.es_su_docente OR r.coordina FROM r
$f$;

CREATE OR REPLACE FUNCTION public.escolar_contexto()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO '' AS $f$
  WITH mias AS (
    SELECT m.institucion_id, array_agg(m.rol ORDER BY m.rol) AS roles FROM escolar.membresia m WHERE m.usuario_id = (SELECT auth.uid()) GROUP BY m.institucion_id
  )
  SELECT jsonb_build_object('usuario', (SELECT auth.uid()), 'instituciones', coalesce(jsonb_agg(jsonb_build_object(
    'id', i.id, 'nombre', i.nombre, 'lema', i.lema, 'logo_url', i.logo_url, 'foto_url', i.foto_url, 'color', i.color, 'es_demo', i.es_demo,
    'escala_min', i.escala_min, 'escala_max', i.escala_max, 'nota_aprobacion', i.nota_aprobacion, 'roles', mias.roles, 'anio', al.anio,
    'periodos', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'numero', p.numero, 'nombre', p.nombre, 'cerrado', p.cerrado) ORDER BY p.numero), '[]'::jsonb) FROM escolar.periodo p WHERE p.anio_id = al.id),
    'componentes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'peso', c.peso) ORDER BY c.orden), '[]'::jsonb) FROM escolar.componente c WHERE c.institucion_id = i.id),
    'asignaciones', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'grado', g.grado, 'letra', g.letra, 'asignatura', sub.nombre,
               'docente', nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), '')) ORDER BY g.grado, g.letra, sub.orden, sub.nombre), '[]'::jsonb)
      FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = al.id
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      LEFT JOIN escolar.persona d ON d.id = s.docente_id
      WHERE mias.roles && ARRAY['rector','secretaria'] OR d.usuario_id = (SELECT auth.uid()) OR escolar.coordina(i.id, s.asignatura_id)
    )
  ) ORDER BY i.nombre), '[]'::jsonb))
  FROM mias JOIN escolar.institucion i ON i.id = mias.institucion_id JOIN escolar.anio_lectivo al ON al.institucion_id = i.id AND al.activo
$f$;

-- Todos los roles de la cuenta, para elegir con cual entrar. 'perfil' es el de la app de aprendizaje (student, teacher o admin).
CREATE OR REPLACE FUNCTION public.escolar_mis_roles() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT jsonb_build_object(
    'perfil', (SELECT p.role FROM public.profiles p WHERE p.id = (SELECT auth.uid())),
    'nombre', (SELECT p.full_name FROM public.profiles p WHERE p.id = (SELECT auth.uid())),
    'roles', coalesce((SELECT jsonb_agg(to_jsonb(q) ORDER BY q.colegio, q.rol) FROM (
      SELECT m.rol, i.id AS institucion, i.nombre AS colegio FROM escolar.membresia m JOIN escolar.institucion i ON i.id = m.institucion_id WHERE m.usuario_id = (SELECT auth.uid())
      UNION
      SELECT 'estudiante', i.id, i.nombre FROM escolar.persona e JOIN escolar.institucion i ON i.id = e.institucion_id
        WHERE e.usuario_id = (SELECT auth.uid()) AND EXISTS (SELECT 1 FROM escolar.matricula ma WHERE ma.estudiante_id = e.id)
      UNION
      SELECT 'acudiente', i.id, i.nombre FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id JOIN escolar.institucion i ON i.id = e.institucion_id
        WHERE a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL) q), '[]'::jsonb))
$f$;

-- Areas: quien puede cambiarlas es rectoria o un coordinador sin restriccion de area.
CREATE OR REPLACE FUNCTION escolar.gestiona_areas(p_institucion uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT escolar.tiene_rol(p_institucion, ARRAY['rector']) OR (
    escolar.tiene_rol(p_institucion, ARRAY['coordinador']) AND NOT EXISTS (SELECT 1 FROM escolar.coordinacion_area c WHERE c.institucion_id = p_institucion AND c.usuario_id = (SELECT auth.uid())))
$f$;

CREATE OR REPLACE FUNCTION public.escolar_areas(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'puede_editar', escolar.gestiona_areas(p_institucion),
    'asignaturas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'nombre', s.nombre, 'area', s.area) ORDER BY s.orden, s.nombre), '[]'::jsonb) FROM escolar.asignatura s WHERE s.institucion_id = p_institucion),
    'coordinadores', (SELECT coalesce(jsonb_agg(jsonb_build_object('usuario', m.usuario_id, 'nombre', p.full_name, 'correo', p.email,
        'areas', (SELECT coalesce(jsonb_agg(c.area ORDER BY c.area), '[]'::jsonb) FROM escolar.coordinacion_area c WHERE c.institucion_id = p_institucion AND c.usuario_id = m.usuario_id)) ORDER BY p.full_name), '[]'::jsonb)
      FROM escolar.membresia m JOIN public.profiles p ON p.id = m.usuario_id WHERE m.institucion_id = p_institucion AND m.rol = 'coordinador'));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_poner_area(p_asignatura uuid, p_area text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
BEGIN
  SELECT s.institucion_id INTO v_inst FROM escolar.asignatura s WHERE s.id = p_asignatura;
  IF v_inst IS NULL OR NOT escolar.gestiona_areas(v_inst) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF btrim(coalesce(p_area, '')) <> '' AND length(btrim(p_area)) NOT BETWEEN 2 AND 60 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.asignatura s SET area = nullif(btrim(coalesce(p_area, '')), '') WHERE s.id = p_asignatura;
END
$f$;

-- Areas de un coordinador. Lista vacia = todas las areas.
CREATE OR REPLACE FUNCTION public.escolar_asignar_areas(p_institucion uuid, p_usuario uuid, p_areas text[]) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  a text;
BEGIN
  IF NOT escolar.gestiona_areas(p_institucion) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = p_usuario AND m.rol = 'coordinador') THEN
    RAISE EXCEPTION 'no_es_coordinador' USING ERRCODE = '22023';
  END IF;
  IF coalesce(array_length(p_areas, 1), 0) > 20 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  DELETE FROM escolar.coordinacion_area c WHERE c.institucion_id = p_institucion AND c.usuario_id = p_usuario;
  FOREACH a IN ARRAY coalesce(p_areas, ARRAY[]::text[]) LOOP
    IF length(btrim(a)) NOT BETWEEN 2 AND 60 THEN
      RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
    END IF;
    INSERT INTO escolar.coordinacion_area (institucion_id, usuario_id, area) VALUES (p_institucion, p_usuario, btrim(a)) ON CONFLICT DO NOTHING;
  END LOOP;
END
$f$;

REVOKE ALL ON FUNCTION escolar.coordina(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.gestiona_areas(uuid) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_mis_roles()', 'public.escolar_areas(uuid)', 'public.escolar_poner_area(uuid, text)', 'public.escolar_asignar_areas(uuid, uuid, text[])', 'public.escolar_contexto()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
