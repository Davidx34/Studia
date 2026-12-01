-- 111: control academico — recuperaciones, plazos de registro y ajustes del colegio. Aditiva sobre 106-110; reemplaza escolar_resumen y definitivas_grupo
-- para que reportes y boletin cuenten la recuperacion igual que la planilla.
-- Recuperacion: solo cambia una definitiva que estaba perdida; queda en la mayor entre la definitiva y la recuperacion, sin pasar de institucion.recuperacion_maxima.
-- Plazos: fuera de las fechas de registro solo coordinacion puede escribir. Se hace cumplir con disparadores, para que valga entre por donde entre.
-- Para deshacer: DROP TRIGGER trg_plazo ON escolar.nota, escolar.actividad, escolar.logro, escolar.observacion_boletin (uno por tabla); DROP FUNCTION escolar.exigir_plazo(), public.escolar_recuperaciones(uuid, uuid),
--   public.escolar_guardar_recuperacion(uuid, uuid, uuid, integer, text), public.escolar_ajustes(uuid), public.escolar_guardar_ajustes(uuid, jsonb);
--   restaurar escolar_resumen (107) y escolar.definitivas_grupo (110); DROP TABLE escolar.recuperacion_historial, escolar.recuperacion; DROP FUNCTION escolar.efectiva(numeric, integer, integer, integer);
--   ALTER TABLE escolar.periodo DROP COLUMN registro_desde, DROP COLUMN registro_hasta; ALTER TABLE escolar.institucion DROP COLUMN recuperacion_maxima;

ALTER TABLE escolar.periodo ADD COLUMN IF NOT EXISTS registro_desde date;
ALTER TABLE escolar.periodo ADD COLUMN IF NOT EXISTS registro_hasta date;
ALTER TABLE escolar.institucion ADD COLUMN IF NOT EXISTS recuperacion_maxima smallint NOT NULL DEFAULT 60 CHECK (recuperacion_maxima BETWEEN 1 AND 100);

CREATE TABLE IF NOT EXISTS escolar.recuperacion (
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  periodo_id uuid NOT NULL REFERENCES escolar.periodo(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  valor smallint CHECK (valor IS NULL OR valor BETWEEN 0 AND 100),
  nota text NOT NULL DEFAULT '' CHECK (length(nota) <= 400),
  actualizada_por uuid,
  actualizada_en timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (asignacion_id, periodo_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_recuperacion_estudiante ON escolar.recuperacion(estudiante_id);
CREATE TABLE IF NOT EXISTS escolar.recuperacion_historial (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  asignacion_id uuid NOT NULL, periodo_id uuid NOT NULL, estudiante_id uuid NOT NULL,
  anterior smallint, nuevo smallint, usuario_id uuid, en timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE escolar.recuperacion ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.recuperacion_historial ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION escolar.efectiva(p_definitiva numeric, p_recuperacion integer, p_aprobacion integer, p_maxima integer) RETURNS numeric
LANGUAGE sql IMMUTABLE SET search_path = '' AS $f$
  SELECT CASE WHEN p_definitiva < p_aprobacion AND p_recuperacion IS NOT NULL THEN greatest(p_definitiva, least(p_recuperacion, p_maxima)::numeric) ELSE p_definitiva END
$f$;

CREATE OR REPLACE FUNCTION escolar.exigir_plazo() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_periodo uuid;
  v record;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  -- Cargas y mantenimiento sin sesion de usuario no se limitan.
  IF (SELECT auth.uid()) IS NULL THEN
    RETURN NEW;
  END IF;
  IF TG_TABLE_NAME = 'nota' THEN
    SELECT a.periodo_id INTO v_periodo FROM escolar.actividad a WHERE a.id = NEW.actividad_id;
  ELSE
    v_periodo := NEW.periodo_id;
  END IF;
  SELECT p.registro_desde, p.registro_hasta, al.institucion_id INTO v FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id WHERE p.id = v_periodo;
  IF (v.registro_desde IS NOT NULL AND v_hoy < v.registro_desde) OR (v.registro_hasta IS NOT NULL AND v_hoy > v.registro_hasta) THEN
    IF NOT escolar.tiene_rol(v.institucion_id, ARRAY['coordinador']) THEN
      RAISE EXCEPTION 'fuera_de_plazo' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN NEW;
END
$f$;
DROP TRIGGER IF EXISTS trg_plazo ON escolar.nota;
CREATE TRIGGER trg_plazo BEFORE INSERT OR UPDATE ON escolar.nota FOR EACH ROW EXECUTE FUNCTION escolar.exigir_plazo();
DROP TRIGGER IF EXISTS trg_plazo ON escolar.actividad;
CREATE TRIGGER trg_plazo BEFORE INSERT OR UPDATE ON escolar.actividad FOR EACH ROW EXECUTE FUNCTION escolar.exigir_plazo();
DROP TRIGGER IF EXISTS trg_plazo ON escolar.logro;
CREATE TRIGGER trg_plazo BEFORE INSERT OR UPDATE ON escolar.logro FOR EACH ROW EXECUTE FUNCTION escolar.exigir_plazo();
DROP TRIGGER IF EXISTS trg_plazo ON escolar.observacion_boletin;
CREATE TRIGGER trg_plazo BEFORE INSERT OR UPDATE ON escolar.observacion_boletin FOR EACH ROW EXECUTE FUNCTION escolar.exigir_plazo();

CREATE OR REPLACE FUNCTION escolar.definitivas_grupo(p_grupo uuid)
RETURNS TABLE (asignacion_id uuid, periodo_id uuid, estudiante_id uuid, valor numeric)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT d.asignacion_id, d.periodo_id, d.estudiante_id, escolar.efectiva(d.valor, r.valor, i.nota_aprobacion, i.recuperacion_maxima)
  FROM (
    SELECT c.asignacion_id, c.periodo_id, c.estudiante_id, round(sum(c.promedio * k.peso) / sum(k.peso)) AS valor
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
  ) d
  JOIN escolar.grupo g ON g.id = p_grupo
  JOIN escolar.anio_lectivo al ON al.id = g.anio_id
  JOIN escolar.institucion i ON i.id = al.institucion_id
  LEFT JOIN escolar.recuperacion r ON r.asignacion_id = d.asignacion_id AND r.periodo_id = d.periodo_id AND r.estudiante_id = d.estudiante_id
$f$;

CREATE OR REPLACE FUNCTION public.escolar_resumen(p_institucion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_todo boolean;
  v_anio uuid;
BEGIN
  SELECT bool_or(m.rol IN ('rector', 'coordinador', 'secretaria')) INTO v_todo
  FROM escolar.membresia m WHERE m.institucion_id = p_institucion AND m.usuario_id = (SELECT auth.uid());
  IF v_todo IS NULL THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT al.id INTO v_anio FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id
  WHERE p.id = p_periodo AND al.institucion_id = p_institucion;
  IF v_anio IS NULL THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;

  RETURN (
    WITH cursos AS (
      SELECT s.id, s.grupo_id, g.grado, g.letra, sub.nombre AS asignatura, sub.orden
      FROM escolar.asignacion s
      JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
      LEFT JOIN escolar.persona d ON d.id = s.docente_id
      WHERE v_todo OR d.usuario_id = (SELECT auth.uid())
    ), matriculados AS (
      SELECT c.id AS asignacion_id, m.estudiante_id FROM cursos c JOIN escolar.matricula m ON m.grupo_id = c.grupo_id AND m.estado = 'activa'
    ), actividades AS (
      SELECT a.id, a.asignacion_id, a.componente_id FROM escolar.actividad a JOIN cursos c ON c.id = a.asignacion_id
      WHERE a.periodo_id = p_periodo AND a.anulada_en IS NULL
    ), por_componente AS (
      SELECT a.asignacion_id, n.estudiante_id, a.componente_id, avg(n.valor::numeric) AS promedio, count(n.valor) AS puestas
      FROM actividades a
      JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
      JOIN matriculados m ON m.asignacion_id = a.asignacion_id AND m.estudiante_id = n.estudiante_id
      GROUP BY a.asignacion_id, n.estudiante_id, a.componente_id
    ), sin_recuperar AS (
      SELECT p.asignacion_id, p.estudiante_id, round(sum(p.promedio * k.peso) / sum(k.peso)) AS valor, sum(p.puestas) AS puestas
      FROM por_componente p JOIN escolar.componente k ON k.id = p.componente_id
      GROUP BY p.asignacion_id, p.estudiante_id
    ), definitivas AS (
      SELECT d.asignacion_id, d.estudiante_id, escolar.efectiva(d.valor, r.valor, i.nota_aprobacion, i.recuperacion_maxima) AS valor, d.puestas
      FROM sin_recuperar d
      JOIN escolar.institucion i ON i.id = p_institucion
      LEFT JOIN escolar.recuperacion r ON r.asignacion_id = d.asignacion_id AND r.periodo_id = p_periodo AND r.estudiante_id = d.estudiante_id
    ), cortes AS (
      SELECT array_agg(n.desde::numeric ORDER BY n.desde) AS desde FROM escolar.nivel_desempeno n WHERE n.institucion_id = p_institucion
    ), niveladas AS (
      SELECT d.*, width_bucket(d.valor, k.desde) AS nivel FROM definitivas d CROSS JOIN cortes k
    ), agregadas AS (
      SELECT x.asignacion_id, count(*) AS con_nota, sum(x.valor) AS suma, sum(x.puestas) AS puestas,
             jsonb_build_array(count(*) FILTER (WHERE x.nivel = 1), count(*) FILTER (WHERE x.nivel = 2), count(*) FILTER (WHERE x.nivel = 3),
                               count(*) FILTER (WHERE x.nivel = 4), count(*) FILTER (WHERE x.nivel = 5), count(*) FILTER (WHERE x.nivel = 6)) AS niveles
      FROM niveladas x GROUP BY x.asignacion_id
    ), por_matricula AS (
      SELECT m.asignacion_id, count(*) AS n FROM matriculados m GROUP BY m.asignacion_id
    ), por_actividad AS (
      SELECT a.asignacion_id, count(*) AS n FROM actividades a GROUP BY a.asignacion_id
    )
    SELECT coalesce(jsonb_agg(jsonb_build_object(
      'asignacion', c.id, 'grado', c.grado, 'letra', c.letra, 'asignatura', c.asignatura,
      'estudiantes', coalesce(e.n, 0),
      'con_nota', coalesce(r.con_nota, 0), 'suma', coalesce(r.suma, 0), 'niveles', coalesce(r.niveles, '[]'::jsonb),
      'esperadas', coalesce(t.n, 0) * coalesce(e.n, 0),
      'puestas', coalesce(r.puestas, 0)
    ) ORDER BY c.grado, c.letra, c.orden), '[]'::jsonb)
    FROM cursos c
    LEFT JOIN agregadas r ON r.asignacion_id = c.id
    LEFT JOIN por_matricula e ON e.asignacion_id = c.id
    LEFT JOIN por_actividad t ON t.asignacion_id = c.id
  );
END
$f$;

-- Definitivas del periodo con su recuperacion, y si hoy se puede registrar. La usan la planilla y la pantalla de recuperaciones.
CREATE OR REPLACE FUNCTION public.escolar_recuperaciones(p_asignacion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  p record;
  i record;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_ver THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT x.cerrado, x.registro_desde, x.registro_hasta INTO p FROM escolar.periodo x WHERE x.id = p_periodo AND x.anio_id = v.anio_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'periodo_invalido' USING ERRCODE = '22023';
  END IF;
  SELECT x.nota_aprobacion, x.recuperacion_maxima INTO i FROM escolar.institucion x WHERE x.id = v.institucion_id;
  RETURN jsonb_build_object(
    'puede_editar', v.puede_editar,
    'maxima', i.recuperacion_maxima,
    'desde', p.registro_desde, 'hasta', p.registro_hasta,
    'fuera_de_plazo', NOT escolar.tiene_rol(v.institucion_id, ARRAY['coordinador'])
      AND ((p.registro_desde IS NOT NULL AND v_hoy < p.registro_desde) OR (p.registro_hasta IS NOT NULL AND v_hoy > p.registro_hasta)),
    'estudiantes', (
      WITH defs AS (
        SELECT c.estudiante_id, round(sum(c.promedio * k.peso) / sum(k.peso)) AS valor
        FROM (SELECT n.estudiante_id, a.componente_id, avg(n.valor::numeric) AS promedio
              FROM escolar.actividad a JOIN escolar.nota n ON n.actividad_id = a.id AND n.valor IS NOT NULL
              WHERE a.asignacion_id = p_asignacion AND a.periodo_id = p_periodo AND a.anulada_en IS NULL
              GROUP BY n.estudiante_id, a.componente_id) c
        JOIN escolar.componente k ON k.id = c.componente_id GROUP BY c.estudiante_id
      )
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'definitiva', d.valor, 'recuperacion', r.valor, 'nota', coalesce(r.nota, ''))
               ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id
      LEFT JOIN defs d ON d.estudiante_id = e.id
      LEFT JOIN escolar.recuperacion r ON r.asignacion_id = p_asignacion AND r.periodo_id = p_periodo AND r.estudiante_id = e.id
      WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'));
END
$f$;

-- p_valor NULL quita la recuperacion. Se permite con el periodo cerrado: es cuando se recupera.
CREATE OR REPLACE FUNCTION public.escolar_guardar_recuperacion(p_asignacion uuid, p_periodo uuid, p_estudiante uuid, p_valor integer, p_nota text DEFAULT '') RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_anterior smallint;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id)
     OR NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = p_estudiante AND m.estado = 'activa') THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF p_valor IS NOT NULL AND NOT EXISTS (SELECT 1 FROM escolar.institucion i WHERE i.id = v.institucion_id AND p_valor BETWEEN i.escala_min AND i.escala_max) THEN
    RAISE EXCEPTION 'fuera_de_escala' USING ERRCODE = '22023';
  END IF;
  SELECT r.valor INTO v_anterior FROM escolar.recuperacion r WHERE r.asignacion_id = p_asignacion AND r.periodo_id = p_periodo AND r.estudiante_id = p_estudiante FOR UPDATE;
  INSERT INTO escolar.recuperacion (asignacion_id, periodo_id, estudiante_id, valor, nota, actualizada_por)
  VALUES (p_asignacion, p_periodo, p_estudiante, p_valor, left(btrim(coalesce(p_nota, '')), 400), (SELECT auth.uid()))
  ON CONFLICT (asignacion_id, periodo_id, estudiante_id) DO UPDATE SET valor = EXCLUDED.valor, nota = EXCLUDED.nota, actualizada_por = EXCLUDED.actualizada_por, actualizada_en = now();
  IF v_anterior IS DISTINCT FROM p_valor THEN
    INSERT INTO escolar.recuperacion_historial (asignacion_id, periodo_id, estudiante_id, anterior, nuevo, usuario_id)
    VALUES (p_asignacion, p_periodo, p_estudiante, v_anterior, p_valor, (SELECT auth.uid()));
  END IF;
END
$f$;

CREATE OR REPLACE FUNCTION public.escolar_ajustes(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (
    SELECT jsonb_build_object('puede_editar', escolar.tiene_rol(p_institucion, ARRAY['coordinador']),
      'nombre', i.nombre, 'lema', i.lema, 'color', i.color, 'logo_url', i.logo_url, 'foto_url', i.foto_url,
      'nota_aprobacion', i.nota_aprobacion, 'max_reprobadas', i.max_reprobadas, 'umbral_citacion', i.umbral_citacion, 'recuperacion_maxima', i.recuperacion_maxima,
      'niveles', (SELECT jsonb_agg(jsonb_build_object('orden', n.orden, 'nombre', n.nombre, 'sigla', n.sigla, 'desde', n.desde) ORDER BY n.orden) FROM escolar.nivel_desempeno n WHERE n.institucion_id = i.id),
      'componentes', (SELECT jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'peso', c.peso) ORDER BY c.orden) FROM escolar.componente c WHERE c.institucion_id = i.id),
      'periodos', (SELECT jsonb_agg(jsonb_build_object('id', p.id, 'nombre', p.nombre, 'peso', p.peso, 'cerrado', p.cerrado, 'registro_desde', p.registro_desde, 'registro_hasta', p.registro_hasta) ORDER BY p.numero)
                   FROM escolar.periodo p JOIN escolar.anio_lectivo al ON al.id = p.anio_id AND al.activo WHERE al.institucion_id = i.id))
    FROM escolar.institucion i WHERE i.id = p_institucion);
END
$f$;

-- Guarda todos los ajustes de una vez; si algo no cuadra, no cambia nada.
CREATE OR REPLACE FUNCTION public.escolar_guardar_ajustes(p_institucion uuid, p_datos jsonb) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  i escolar.institucion%ROWTYPE;
  v_aprobacion integer := (p_datos->>'nota_aprobacion')::integer;
  v_n integer;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['coordinador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT * INTO i FROM escolar.institucion x WHERE x.id = p_institucion FOR UPDATE;
  IF v_aprobacion IS NULL OR v_aprobacion <= i.escala_min OR v_aprobacion > i.escala_max THEN
    RAISE EXCEPTION 'aprobacion_invalida' USING ERRCODE = '22023';
  END IF;
  IF length(btrim(coalesce(p_datos->>'nombre', ''))) NOT BETWEEN 3 AND 120
     OR coalesce(p_datos->>'logo_url', '') !~ '^(https://\S+)?$' OR coalesce(p_datos->>'foto_url', '') !~ '^(https://\S+)?$' THEN
    RAISE EXCEPTION 'identidad_invalida' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.institucion x SET
    nombre = btrim(p_datos->>'nombre'), lema = left(coalesce(p_datos->>'lema', ''), 200), color = nullif(p_datos->>'color', ''),
    logo_url = nullif(p_datos->>'logo_url', ''), foto_url = nullif(p_datos->>'foto_url', ''), nota_aprobacion = v_aprobacion,
    max_reprobadas = (p_datos->>'max_reprobadas')::smallint, umbral_citacion = (p_datos->>'umbral_citacion')::smallint,
    recuperacion_maxima = (p_datos->>'recuperacion_maxima')::smallint
  WHERE x.id = p_institucion;

  -- Niveles: se reemplazan juntos. El primero empieza en la nota minima y el segundo en la de aprobacion.
  v_n := jsonb_array_length(p_datos->'niveles');
  IF v_n NOT BETWEEN 2 AND 6
     OR (p_datos->'niveles'->0->>'desde')::integer <> i.escala_min OR (p_datos->'niveles'->1->>'desde')::integer <> v_aprobacion
     OR EXISTS (SELECT 1 FROM generate_series(1, v_n - 1) k WHERE (p_datos->'niveles'->k->>'desde')::integer <= (p_datos->'niveles'->(k - 1)->>'desde')::integer
                                                                OR (p_datos->'niveles'->k->>'desde')::integer > i.escala_max)
     OR EXISTS (SELECT 1 FROM jsonb_array_elements(p_datos->'niveles') x WHERE length(btrim(coalesce(x->>'nombre', ''))) NOT BETWEEN 1 AND 30 OR length(btrim(coalesce(x->>'sigla', ''))) NOT BETWEEN 1 AND 4) THEN
    RAISE EXCEPTION 'niveles_invalidos' USING ERRCODE = '22023';
  END IF;
  DELETE FROM escolar.nivel_desempeno n WHERE n.institucion_id = p_institucion;
  INSERT INTO escolar.nivel_desempeno (institucion_id, orden, nombre, sigla, desde)
  SELECT p_institucion, x.pos, btrim(x.v->>'nombre'), btrim(x.v->>'sigla'), (x.v->>'desde')::smallint FROM jsonb_array_elements(p_datos->'niveles') WITH ORDINALITY AS x(v, pos);

  IF (SELECT count(*) FROM jsonb_array_elements(p_datos->'componentes') x JOIN escolar.componente c ON c.id = (x->>'id')::uuid AND c.institucion_id = p_institucion)
       <> (SELECT count(*) FROM escolar.componente c WHERE c.institucion_id = p_institucion)
     OR (SELECT sum((x->>'peso')::integer) FROM jsonb_array_elements(p_datos->'componentes') x) <> 100 THEN
    RAISE EXCEPTION 'componentes_no_suman_100' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.componente c SET nombre = btrim(x.v->>'nombre'), peso = (x.v->>'peso')::smallint
  FROM jsonb_array_elements(p_datos->'componentes') AS x(v) WHERE c.id = (x.v->>'id')::uuid AND c.institucion_id = p_institucion;

  IF (SELECT sum((x->>'peso')::integer) FROM jsonb_array_elements(p_datos->'periodos') x) <> 100 THEN
    RAISE EXCEPTION 'periodos_no_suman_100' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM jsonb_array_elements(p_datos->'periodos') x WHERE nullif(x->>'registro_desde', '')::date > nullif(x->>'registro_hasta', '')::date) THEN
    RAISE EXCEPTION 'plazo_invertido' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.periodo p SET peso = (x.v->>'peso')::smallint, cerrado = (x.v->>'cerrado')::boolean,
    registro_desde = nullif(x.v->>'registro_desde', '')::date, registro_hasta = nullif(x.v->>'registro_hasta', '')::date
  FROM jsonb_array_elements(p_datos->'periodos') AS x(v), escolar.anio_lectivo al
  WHERE p.id = (x.v->>'id')::uuid AND al.id = p.anio_id AND al.institucion_id = p_institucion;
END
$f$;

REVOKE ALL ON FUNCTION escolar.efectiva(numeric, integer, integer, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.exigir_plazo() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.escolar_recuperaciones(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_recuperacion(uuid, uuid, uuid, integer, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_ajustes(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_ajustes(uuid, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_recuperaciones(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_recuperacion(uuid, uuid, uuid, integer, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_ajustes(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_ajustes(uuid, jsonb) TO authenticated;
