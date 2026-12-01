-- 110: control academico — logros, observaciones para el boletin, boletin y datos de promocion. Aditiva sobre 106-109.
-- Los logros se comparten entre los grupos de un mismo grado (asignatura + grado + periodo); a quien aplica se marca por estudiante.
-- Boletines: los ven rectoria, coordinacion y secretaria. Logros y observaciones: su docente o coordinacion, con el periodo abierto.
-- Para deshacer: DROP FUNCTION public.escolar_logros(uuid, uuid), public.escolar_guardar_logro(uuid, uuid, text, uuid), public.escolar_marcar_logro(uuid, uuid, uuid[], boolean),
--   public.escolar_observar_boletin(uuid, uuid, uuid, text), public.escolar_boletines(uuid, uuid), escolar.definitivas_grupo(uuid);
--   DROP TABLE escolar.observacion_boletin, escolar.logro_estudiante, escolar.logro; ALTER TABLE escolar.institucion DROP COLUMN max_reprobadas;

-- Con cuantas asignaturas perdidas todavia se puede ser promovido (3 o mas = no promovido). Lo define el manual de evaluacion de cada colegio.
ALTER TABLE escolar.institucion ADD COLUMN IF NOT EXISTS max_reprobadas smallint NOT NULL DEFAULT 2 CHECK (max_reprobadas BETWEEN 0 AND 10);

CREATE TABLE IF NOT EXISTS escolar.logro (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignatura_id uuid NOT NULL REFERENCES escolar.asignatura(id) ON DELETE CASCADE,
  periodo_id uuid NOT NULL REFERENCES escolar.periodo(id) ON DELETE CASCADE,
  grado smallint NOT NULL,
  texto text NOT NULL CHECK (length(btrim(texto)) BETWEEN 3 AND 500),
  creado_por uuid,
  creado_en timestamptz NOT NULL DEFAULT clock_timestamp(),
  anulado_en timestamptz
);
CREATE INDEX IF NOT EXISTS idx_logro_busqueda ON escolar.logro(asignatura_id, grado, periodo_id) WHERE anulado_en IS NULL;
CREATE TABLE IF NOT EXISTS escolar.logro_estudiante (
  logro_id uuid NOT NULL REFERENCES escolar.logro(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  PRIMARY KEY (logro_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_logro_estudiante ON escolar.logro_estudiante(estudiante_id);
CREATE TABLE IF NOT EXISTS escolar.observacion_boletin (
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  periodo_id uuid NOT NULL REFERENCES escolar.periodo(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  texto text NOT NULL CHECK (length(texto) <= 600),
  actualizada_por uuid,
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asignacion_id, periodo_id, estudiante_id)
);
ALTER TABLE escolar.logro ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.logro_estudiante ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.observacion_boletin ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- Definitiva de cada estudiante del grupo por asignacion y periodo (la misma cuenta que la planilla y el resumen).
CREATE OR REPLACE FUNCTION escolar.definitivas_grupo(p_grupo uuid)
RETURNS TABLE (asignacion_id uuid, periodo_id uuid, estudiante_id uuid, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT c.asignacion_id, c.periodo_id, c.estudiante_id, round(sum(c.promedio * k.peso) / sum(k.peso))
  FROM (
    SELECT a.asignacion_id, a.periodo_id, n.estudiante_id, a.componente_id, avg(n.valor::numeric) AS promedio
    FROM escolar.asignacion s
    JOIN escolar.actividad a ON a.asignacion_id = s.id AND a.anulada_en IS NULL
    JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
    WHERE s.grupo_id = p_grupo
    GROUP BY a.asignacion_id, a.periodo_id, n.estudiante_id, a.componente_id
  ) c
  JOIN escolar.componente k ON k.id = c.componente_id
  GROUP BY c.asignacion_id, c.periodo_id, c.estudiante_id
$f$;

CREATE OR REPLACE FUNCTION public.escolar_logros(p_asignacion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s record;
  v_cerrado boolean;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.cerrado INTO v_cerrado FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  SELECT x.asignatura_id, g.grado INTO s FROM escolar.asignacion x JOIN escolar.grupo g ON g.id = x.grupo_id WHERE x.id = p_asignacion;
  RETURN jsonb_build_object(
    'puede_editar', v.puede_editar AND NOT v_cerrado,
    'logros', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'texto', l.texto) ORDER BY l.creado_en, l.id), '[]'::jsonb)
               FROM escolar.logro l WHERE l.asignatura_id = s.asignatura_id AND l.grado = s.grado AND l.periodo_id = p_periodo AND l.anulado_en IS NULL),
    'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres,
        'logros', (SELECT coalesce(jsonb_agg(le.logro_id), '[]'::jsonb) FROM escolar.logro_estudiante le JOIN escolar.logro l ON l.id = le.logro_id
                   WHERE le.estudiante_id = e.id AND l.asignatura_id = s.asignatura_id AND l.periodo_id = p_periodo AND l.anulado_en IS NULL),
        'observacion', coalesce((SELECT o.texto FROM escolar.observacion_boletin o WHERE o.asignacion_id = p_asignacion AND o.periodo_id = p_periodo AND o.estudiante_id = e.id), '')
      ) ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'));
END
$f$;

-- p_logro NULL crea; p_texto NULL anula (no se borra).
CREATE OR REPLACE FUNCTION public.escolar_guardar_logro(p_asignacion uuid, p_periodo uuid, p_texto text, p_logro uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  s record;
  v_id uuid;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id AND NOT p.cerrado) THEN
    RAISE EXCEPTION 'periodo_cerrado' USING ERRCODE = '22023';
  END IF;
  SELECT x.asignatura_id, g.grado INTO s FROM escolar.asignacion x JOIN escolar.grupo g ON g.id = x.grupo_id WHERE x.id = p_asignacion;
  IF p_texto IS NOT NULL AND length(btrim(p_texto)) NOT BETWEEN 3 AND 500 THEN
    RAISE EXCEPTION 'texto_invalido' USING ERRCODE = '22023';
  END IF;
  IF p_logro IS NULL THEN
    IF p_texto IS NULL THEN
      RAISE EXCEPTION 'texto_invalido' USING ERRCODE = '22023';
    END IF;
    INSERT INTO escolar.logro (asignatura_id, periodo_id, grado, texto, creado_por) VALUES (s.asignatura_id, p_periodo, s.grado, btrim(p_texto), (SELECT auth.uid())) RETURNING id INTO v_id;
  ELSE
    UPDATE escolar.logro l SET texto = coalesce(btrim(p_texto), l.texto), anulado_en = CASE WHEN p_texto IS NULL THEN now() END
    WHERE l.id = p_logro AND l.asignatura_id = s.asignatura_id AND l.grado = s.grado AND l.periodo_id = p_periodo AND l.anulado_en IS NULL
    RETURNING l.id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'logro_no_existe' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN v_id;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_marcar_logro(p_asignacion uuid, p_logro uuid, p_estudiantes uuid[], p_marcar boolean) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM escolar.logro l JOIN escolar.periodo p ON p.id = l.periodo_id AND NOT p.cerrado
    JOIN escolar.asignacion x ON x.id = p_asignacion AND x.asignatura_id = l.asignatura_id
    JOIN escolar.grupo g ON g.id = x.grupo_id AND g.grado = l.grado
    WHERE l.id = p_logro AND l.anulado_en IS NULL AND p.anio_id = v.anio_id) THEN
    RAISE EXCEPTION 'logro_no_existe' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM unnest(p_estudiantes) e WHERE NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = e AND m.estado = 'activa')) THEN
    RAISE EXCEPTION 'estudiante_no_matriculado' USING ERRCODE = '22023';
  END IF;
  IF p_marcar THEN
    INSERT INTO escolar.logro_estudiante (logro_id, estudiante_id) SELECT p_logro, e FROM unnest(p_estudiantes) e ON CONFLICT DO NOTHING;
  ELSE
    DELETE FROM escolar.logro_estudiante le WHERE le.logro_id = p_logro AND le.estudiante_id = ANY (p_estudiantes);
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_observar_boletin(p_asignacion uuid, p_periodo uuid, p_estudiante uuid, p_texto text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id AND NOT p.cerrado) THEN
    RAISE EXCEPTION 'periodo_cerrado' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = p_estudiante AND m.estado = 'activa') THEN
    RAISE EXCEPTION 'estudiante_no_matriculado' USING ERRCODE = '22023';
  END IF;
  INSERT INTO escolar.observacion_boletin (asignacion_id, periodo_id, estudiante_id, texto, actualizada_por)
  VALUES (p_asignacion, p_periodo, p_estudiante, left(btrim(coalesce(p_texto, '')), 600), (SELECT auth.uid()))
  ON CONFLICT (asignacion_id, periodo_id, estudiante_id) DO UPDATE SET texto = EXCLUDED.texto, actualizada_por = EXCLUDED.actualizada_por, actualizada_en = now();
END
$f$;

-- Todo el curso de una vez (p_asignacion es cualquiera del grupo): definitivas hasta el periodo pedido y, del periodo pedido, logros, observaciones y asistencia.
CREATE OR REPLACE FUNCTION public.escolar_boletines(p_asignacion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_numero smallint;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT escolar.tiene_rol(v.institucion_id, ARRAY['rector', 'coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT p.numero INTO v_numero FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id;
  IF v_numero IS NULL THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  RETURN (
    WITH defs AS MATERIALIZED (SELECT * FROM escolar.definitivas_grupo(v.grupo_id)),
    cursos AS (
      SELECT x.id, x.asignatura_id, sub.nombre, sub.orden, nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), '') AS docente
      FROM escolar.asignacion x JOIN escolar.asignatura sub ON sub.id = x.asignatura_id LEFT JOIN escolar.persona d ON d.id = x.docente_id
      WHERE x.grupo_id = v.grupo_id
    ), periodos AS (
      SELECT p.id, p.numero, p.peso FROM escolar.periodo p WHERE p.anio_id = v.anio_id AND p.numero <= v_numero
    )
    SELECT jsonb_build_object(
      'max_reprobadas', (SELECT i.max_reprobadas FROM escolar.institucion i WHERE i.id = v.institucion_id),
      'periodos', (SELECT jsonb_agg(jsonb_build_object('numero', p.numero, 'peso', p.peso) ORDER BY p.numero) FROM periodos p),
      'periodos_del_anio', (SELECT count(*) FROM escolar.periodo p WHERE p.anio_id = v.anio_id),
      'estudiantes', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'nombre', e.apellidos || ' ' || e.nombres,
        'asignaturas', (SELECT coalesce(jsonb_agg(jsonb_build_object(
            'nombre', c.nombre, 'docente', c.docente,
            'notas', (SELECT coalesce(jsonb_object_agg(p.numero, d.valor), '{}'::jsonb) FROM defs d JOIN periodos p ON p.id = d.periodo_id WHERE d.asignacion_id = c.id AND d.estudiante_id = e.id),
            'logros', (SELECT coalesce(jsonb_agg(l.texto ORDER BY l.creado_en), '[]'::jsonb) FROM escolar.logro_estudiante le JOIN escolar.logro l ON l.id = le.logro_id
                       WHERE le.estudiante_id = e.id AND l.asignatura_id = c.asignatura_id AND l.periodo_id = p_periodo AND l.anulado_en IS NULL),
            'observacion', (SELECT o.texto FROM escolar.observacion_boletin o WHERE o.asignacion_id = c.id AND o.periodo_id = p_periodo AND o.estudiante_id = e.id)
          ) ORDER BY c.orden, c.nombre), '[]'::jsonb) FROM cursos c),
        'asistencia', (SELECT jsonb_build_object('faltas', count(*) FILTER (WHERE a.estado = 'falto'), 'retardos', count(*) FILTER (WHERE a.estado = 'retardo'),
                         'evasiones', count(*) FILTER (WHERE a.estado = 'evasion'), 'justificadas', count(*) FILTER (WHERE a.justificacion IS NOT NULL))
                       FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id JOIN cursos c ON c.id = sc.asignacion_id WHERE a.estudiante_id = e.id AND a.estado <> 'asistio')
      ) ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa')));
END
$f$;

REVOKE ALL ON FUNCTION escolar.definitivas_grupo(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.escolar_logros(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_logro(uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_marcar_logro(uuid, uuid, uuid[], boolean) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_observar_boletin(uuid, uuid, uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_boletines(uuid, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_logros(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_logro(uuid, uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_marcar_logro(uuid, uuid, uuid[], boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_observar_boletin(uuid, uuid, uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_boletines(uuid, uuid) TO authenticated;

-- Nota: la asistencia del boletin cuenta las novedades del año hasta hoy (las clases no estan ligadas a un periodo).
