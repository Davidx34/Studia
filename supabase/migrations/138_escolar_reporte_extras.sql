-- 138: SOI, reportes: areas de las asignaturas, plantillas compartidas del colegio y asistencia dia por dia.
--   Leen los cargos del colegio. Comparten plantillas rector y coordinador; cambia o borra una quien la creo, o el rector.
--   La asistencia diaria tiene el mismo alcance que escolar_reporte_complementos (137).
-- Para deshacer: DROP FUNCTION public.escolar_reporte_extras(uuid), public.escolar_guardar_plantilla(uuid, text, jsonb), public.escolar_borrar_plantilla(uuid),
--   public.escolar_reporte_dias(uuid, uuid, date, date); DROP TABLE escolar.plantilla_reporte.

CREATE TABLE IF NOT EXISTS escolar.plantilla_reporte (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nombre text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 40),
  definicion jsonb NOT NULL CHECK (jsonb_typeof(definicion) = 'object' AND length(definicion::text) <= 2000),
  creada_por uuid NOT NULL,
  creada_en timestamptz NOT NULL DEFAULT now(),
  UNIQUE (institucion_id, nombre)
);
ALTER TABLE escolar.plantilla_reporte ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON escolar.plantilla_reporte FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.escolar_reporte_extras(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN jsonb_build_object(
    'areas', (SELECT coalesce(jsonb_object_agg(s.nombre, s.area), '{}'::jsonb) FROM escolar.asignatura s WHERE s.institucion_id = p_institucion AND s.area IS NOT NULL),
    'puede_compartir', escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']),
    'plantillas', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'definicion', p.definicion,
        'puede_borrar', p.creada_por = (SELECT auth.uid()) OR escolar.tiene_rol(p_institucion, ARRAY['rector'])) ORDER BY p.nombre), '[]'::jsonb)
      FROM escolar.plantilla_reporte p WHERE p.institucion_id = p_institucion));
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_guardar_plantilla(p_institucion uuid, p_nombre text, p_definicion jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_filas integer;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF (SELECT count(*) FROM escolar.plantilla_reporte p WHERE p.institucion_id = p_institucion AND p.nombre <> btrim(p_nombre)) >= 30 THEN
    RAISE EXCEPTION 'demasiadas' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.plantilla_reporte AS p (institucion_id, nombre, definicion, creada_por)
  VALUES (p_institucion, btrim(p_nombre), p_definicion, (SELECT auth.uid()))
  ON CONFLICT (institucion_id, nombre) DO UPDATE SET definicion = excluded.definicion
    WHERE p.creada_por = (SELECT auth.uid()) OR escolar.tiene_rol(p_institucion, ARRAY['rector']);
  GET DIAGNOSTICS v_filas = ROW_COUNT;
  IF v_filas = 0 THEN
    RAISE EXCEPTION 'de_otra_persona' USING ERRCODE = '42501';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_borrar_plantilla(p_plantilla uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  DELETE FROM escolar.plantilla_reporte p
  WHERE p.id = p_plantilla AND escolar.tiene_rol(p.institucion_id, ARRAY['rector', 'coordinador'])
    AND (p.creada_por = (SELECT auth.uid()) OR escolar.tiene_rol(p.institucion_id, ARRAY['rector']));
  IF NOT FOUND THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_reporte_dias(p_institucion uuid, p_periodo uuid, p_desde date, p_hasta date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_anio uuid;
  v_todo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL OR p_desde IS NULL OR p_hasta IS NULL OR p_hasta < p_desde OR p_hasta - p_desde > 400 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  v_todo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'secretaria']);
  RETURN (SELECT coalesce(jsonb_agg(to_jsonb(q) ORDER BY q.fecha, q.grado, q.letra, q.asignatura), '[]'::jsonb) FROM (
    SELECT sc.fecha, g.grado, g.letra, sub.nombre AS asignatura,
      count(*) AS clases,
      count(*) FILTER (WHERE a.estado = 'falto') AS faltas,
      count(*) FILTER (WHERE a.estado = 'retardo') AS retardos,
      count(*) FILTER (WHERE a.estado = 'evasion') AS evasiones,
      count(*) FILTER (WHERE a.estado <> 'asistio' AND a.justificacion IS NOT NULL) AS justificadas
    FROM escolar.sesion_clase sc
    JOIN escolar.asignacion s ON s.id = sc.asignacion_id
    JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
    JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
    JOIN escolar.asistencia a ON a.sesion_id = sc.id
    LEFT JOIN escolar.persona d ON d.id = s.docente_id
    WHERE sc.fecha BETWEEN p_desde AND p_hasta
      AND (v_todo OR d.usuario_id = (SELECT auth.uid()) OR escolar.coordina(p_institucion, s.asignatura_id))
    GROUP BY sc.fecha, g.grado, g.letra, sub.nombre) q);
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_reporte_extras(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_plantilla(uuid, text, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_borrar_plantilla(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_reporte_dias(uuid, uuid, date, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_reporte_extras(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_plantilla(uuid, text, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_borrar_plantilla(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_reporte_dias(uuid, uuid, date, date) TO authenticated;
