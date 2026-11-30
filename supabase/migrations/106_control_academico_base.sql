-- 106: control academico, base y planilla de notas (primera parte: estructura del colegio y notas).
--
-- Las tablas viven en el esquema `escolar`, que NO esta expuesto en la API y al que `anon`/`authenticated` no tienen acceso.
-- La app entra solo por las funciones public.escolar_* (SECURITY DEFINER), que comprueban el rol de quien llama (auth.uid()).
-- Un estudiante o docente del colegio es una `persona`: NO necesita cuenta. `persona.usuario_id` la une a una cuenta de la app cuando exista.
-- Aditiva: no toca ninguna tabla existente.
-- Para deshacer: DROP FUNCTION public.escolar_contexto(), public.escolar_planilla(uuid, uuid), public.escolar_guardar_notas(uuid, jsonb),
--   public.escolar_guardar_actividad(uuid, uuid, uuid, text, uuid), public.escolar_anular_actividad(uuid); DROP SCHEMA escolar CASCADE;

CREATE SCHEMA IF NOT EXISTS escolar;
REVOKE ALL ON SCHEMA escolar FROM PUBLIC, anon, authenticated;

CREATE TABLE IF NOT EXISTS escolar.institucion (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nombre          text NOT NULL,
  lema            text NOT NULL DEFAULT '',
  logo_url        text,
  foto_url        text,
  color           text CHECK (color IS NULL OR color ~ '^#[0-9a-fA-F]{6}$'),
  escala_min      smallint NOT NULL DEFAULT 1,
  escala_max      smallint NOT NULL DEFAULT 100,
  nota_aprobacion smallint NOT NULL DEFAULT 60,
  es_demo         boolean NOT NULL DEFAULT false,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CHECK (escala_min < nota_aprobacion AND nota_aprobacion <= escala_max)
);

CREATE TABLE IF NOT EXISTS escolar.anio_lectivo (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  anio           smallint NOT NULL,
  activo         boolean NOT NULL DEFAULT true,
  UNIQUE (institucion_id, anio)
);

CREATE TABLE IF NOT EXISTS escolar.periodo (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anio_id uuid NOT NULL REFERENCES escolar.anio_lectivo(id) ON DELETE CASCADE,
  numero  smallint NOT NULL CHECK (numero BETWEEN 1 AND 6),
  nombre  text NOT NULL,
  peso    smallint NOT NULL CHECK (peso BETWEEN 0 AND 100),
  cerrado boolean NOT NULL DEFAULT false,
  UNIQUE (anio_id, numero)
);

-- Saber, hacer, ser: los fija el colegio. El docente crea sus actividades dentro de cada uno.
CREATE TABLE IF NOT EXISTS escolar.componente (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nombre         text NOT NULL,
  peso           smallint NOT NULL CHECK (peso BETWEEN 1 AND 100),
  orden          smallint NOT NULL,
  UNIQUE (institucion_id, nombre)
);

CREATE TABLE IF NOT EXISTS escolar.persona (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nombres        text NOT NULL,
  apellidos      text NOT NULL,
  usuario_id     uuid REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_persona_institucion ON escolar.persona(institucion_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_persona_usuario ON escolar.persona(institucion_id, usuario_id) WHERE usuario_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS escolar.membresia (
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  usuario_id     uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  rol            text NOT NULL CHECK (rol IN ('rector', 'coordinador', 'docente', 'secretaria')),
  PRIMARY KEY (institucion_id, usuario_id, rol)
);
CREATE INDEX IF NOT EXISTS idx_membresia_usuario ON escolar.membresia(usuario_id);

CREATE TABLE IF NOT EXISTS escolar.grupo (
  id      uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  anio_id uuid NOT NULL REFERENCES escolar.anio_lectivo(id) ON DELETE CASCADE,
  grado   smallint NOT NULL CHECK (grado BETWEEN 0 AND 11),
  letra   text NOT NULL CHECK (letra ~ '^[A-Z]$'),
  UNIQUE (anio_id, grado, letra)
);

CREATE TABLE IF NOT EXISTS escolar.matricula (
  grupo_id      uuid NOT NULL REFERENCES escolar.grupo(id) ON DELETE CASCADE,
  estudiante_id uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  estado        text NOT NULL DEFAULT 'activa' CHECK (estado IN ('activa', 'retirada')),
  desde         date NOT NULL DEFAULT current_date,
  PRIMARY KEY (grupo_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_matricula_estudiante ON escolar.matricula(estudiante_id);

CREATE TABLE IF NOT EXISTS escolar.asignatura (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  nombre         text NOT NULL,
  orden          smallint NOT NULL DEFAULT 0,
  UNIQUE (institucion_id, nombre)
);

CREATE TABLE IF NOT EXISTS escolar.asignacion (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  grupo_id      uuid NOT NULL REFERENCES escolar.grupo(id) ON DELETE CASCADE,
  asignatura_id uuid NOT NULL REFERENCES escolar.asignatura(id) ON DELETE RESTRICT,
  docente_id    uuid REFERENCES escolar.persona(id) ON DELETE SET NULL,
  UNIQUE (grupo_id, asignatura_id)
);
CREATE INDEX IF NOT EXISTS idx_asignacion_docente ON escolar.asignacion(docente_id);

CREATE TABLE IF NOT EXISTS escolar.actividad (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  asignacion_id uuid NOT NULL REFERENCES escolar.asignacion(id) ON DELETE CASCADE,
  periodo_id    uuid NOT NULL REFERENCES escolar.periodo(id) ON DELETE CASCADE,
  componente_id uuid NOT NULL REFERENCES escolar.componente(id) ON DELETE RESTRICT,
  nombre        text NOT NULL CHECK (length(btrim(nombre)) BETWEEN 1 AND 60),
  creada_en     timestamptz NOT NULL DEFAULT clock_timestamp(),
  creada_por    uuid,
  anulada_en    timestamptz,
  anulada_por   uuid
);
CREATE INDEX IF NOT EXISTS idx_actividad_planilla ON escolar.actividad(asignacion_id, periodo_id) WHERE anulada_en IS NULL;

-- Una fila por actividad y estudiante. valor NULL = nota borrada (la fila se conserva para no perder la version).
CREATE TABLE IF NOT EXISTS escolar.nota (
  actividad_id    uuid NOT NULL REFERENCES escolar.actividad(id) ON DELETE CASCADE,
  estudiante_id   uuid NOT NULL REFERENCES escolar.persona(id) ON DELETE RESTRICT,
  valor           smallint CHECK (valor IS NULL OR valor BETWEEN 0 AND 100),
  version         integer NOT NULL DEFAULT 1,
  actualizado_en  timestamptz NOT NULL DEFAULT now(),
  actualizado_por uuid,
  PRIMARY KEY (actividad_id, estudiante_id)
);
CREATE INDEX IF NOT EXISTS idx_nota_estudiante ON escolar.nota(estudiante_id);

CREATE TABLE IF NOT EXISTS escolar.nota_historial (
  id            bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actividad_id  uuid NOT NULL,
  estudiante_id uuid NOT NULL,
  anterior      smallint,
  nuevo         smallint,
  usuario_id    uuid,
  en            timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_nota_historial_nota ON escolar.nota_historial(actividad_id, estudiante_id);

ALTER TABLE escolar.institucion    ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.anio_lectivo   ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.periodo        ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.componente     ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.persona        ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.membresia      ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.grupo          ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.matricula      ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.asignatura     ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.asignacion     ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.actividad      ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.nota           ENABLE ROW LEVEL SECURITY;
ALTER TABLE escolar.nota_historial ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA escolar FROM PUBLIC, anon, authenticated;

-- Historial: todo cambio de valor queda registrado, venga de donde venga.
CREATE OR REPLACE FUNCTION escolar.registrar_cambio_de_nota() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NEW.valor IS DISTINCT FROM OLD.valor THEN
    INSERT INTO escolar.nota_historial (actividad_id, estudiante_id, anterior, nuevo, usuario_id)
    VALUES (NEW.actividad_id, NEW.estudiante_id, OLD.valor, NEW.valor, NEW.actualizado_por);
  END IF;
  RETURN NEW;
END
$f$;
DROP TRIGGER IF EXISTS trg_nota_historial ON escolar.nota;
CREATE TRIGGER trg_nota_historial AFTER UPDATE ON escolar.nota FOR EACH ROW EXECUTE FUNCTION escolar.registrar_cambio_de_nota();

-- Permisos de quien llama sobre una asignacion. Ver: rector, coordinador, secretaria o su docente. Editar: coordinador o su docente.
CREATE OR REPLACE FUNCTION escolar.permiso_asignacion(p_asignacion uuid)
RETURNS TABLE (institucion_id uuid, anio_id uuid, grupo_id uuid, puede_ver boolean, puede_editar boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  WITH a AS (
    SELECT al.institucion_id, al.id AS anio_id, g.id AS grupo_id, p.usuario_id AS docente_usuario
    FROM escolar.asignacion s
    JOIN escolar.grupo g ON g.id = s.grupo_id
    JOIN escolar.anio_lectivo al ON al.id = g.anio_id
    LEFT JOIN escolar.persona p ON p.id = s.docente_id
    WHERE s.id = p_asignacion
  ), r AS (
    SELECT a.*,
      coalesce(a.docente_usuario = (SELECT auth.uid()), false) AS es_su_docente,
      ARRAY(SELECT m.rol FROM escolar.membresia m WHERE m.institucion_id = a.institucion_id AND m.usuario_id = (SELECT auth.uid())) AS roles
    FROM a
  )
  SELECT r.institucion_id, r.anio_id, r.grupo_id,
         r.es_su_docente OR r.roles && ARRAY['rector', 'coordinador', 'secretaria'],
         r.es_su_docente OR r.roles && ARRAY['coordinador']
  FROM r
$f$;

CREATE OR REPLACE FUNCTION public.escolar_contexto() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  WITH mias AS (
    SELECT m.institucion_id, array_agg(m.rol ORDER BY m.rol) AS roles
    FROM escolar.membresia m WHERE m.usuario_id = (SELECT auth.uid())
    GROUP BY m.institucion_id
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
      WHERE mias.roles && ARRAY['rector', 'coordinador', 'secretaria'] OR d.usuario_id = (SELECT auth.uid())
    )
  ) ORDER BY i.nombre), '[]'::jsonb))
  FROM mias
  JOIN escolar.institucion i ON i.id = mias.institucion_id
  JOIN escolar.anio_lectivo al ON al.institucion_id = i.id AND al.activo
$f$;

CREATE OR REPLACE FUNCTION public.escolar_planilla(p_asignacion uuid, p_periodo uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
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

  RETURN jsonb_build_object(
    'puede_editar', v.puede_editar AND NOT v_cerrado,
    'cerrado', v_cerrado,
    'actividades', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'nombre', a.nombre, 'componente_id', a.componente_id) ORDER BY c.orden, a.creada_en, a.id), '[]'::jsonb)
      FROM escolar.actividad a JOIN escolar.componente c ON c.id = a.componente_id
      WHERE a.asignacion_id = p_asignacion AND a.periodo_id = p_periodo AND a.anulada_en IS NULL),
    'estudiantes', (
      SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres) ORDER BY e.apellidos, e.nombres, e.id), '[]'::jsonb)
      FROM escolar.matricula m JOIN escolar.persona e ON e.id = m.estudiante_id
      WHERE m.grupo_id = v.grupo_id AND m.estado = 'activa'),
    'notas', (
      SELECT coalesce(jsonb_agg(jsonb_build_array(n.actividad_id, n.estudiante_id, n.valor, n.version)), '[]'::jsonb)
      FROM escolar.actividad a JOIN escolar.nota n ON n.actividad_id = a.id
      WHERE a.asignacion_id = p_asignacion AND a.periodo_id = p_periodo AND a.anulada_en IS NULL)
  );
END
$f$;

-- Guarda varias notas de una vez. Cada cambio trae la version que vio quien escribe (0 = no habia nota):
-- si otra persona la cambio antes, responde «conflicto» con lo que hay, en vez de pisarlo.
CREATE OR REPLACE FUNCTION public.escolar_guardar_notas(p_asignacion uuid, p_cambios jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_min smallint;
  v_max smallint;
  c record;
  v_cerrado boolean;
  v_actual escolar.nota%ROWTYPE;
  v_salida jsonb := '[]'::jsonb;
  v_estado text;
  v_motivo text;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF jsonb_typeof(p_cambios) IS DISTINCT FROM 'array' OR jsonb_array_length(p_cambios) > 600 THEN
    RAISE EXCEPTION 'cambios_invalidos' USING ERRCODE = '22023';
  END IF;
  SELECT i.escala_min, i.escala_max INTO v_min, v_max FROM escolar.institucion i WHERE i.id = v.institucion_id;

  FOR c IN
    SELECT * FROM jsonb_to_recordset(p_cambios) AS x(actividad uuid, estudiante uuid, valor integer, version integer)
    ORDER BY actividad, estudiante
  LOOP
    v_estado := 'ok';
    v_motivo := NULL;
    v_actual := NULL;

    SELECT p.cerrado INTO v_cerrado
    FROM escolar.actividad a JOIN escolar.periodo p ON p.id = a.periodo_id
    WHERE a.id = c.actividad AND a.asignacion_id = p_asignacion AND a.anulada_en IS NULL;

    IF NOT FOUND THEN
      v_estado := 'rechazada'; v_motivo := 'actividad_no_existe';
    ELSIF v_cerrado THEN
      v_estado := 'rechazada'; v_motivo := 'periodo_cerrado';
    ELSIF NOT EXISTS (SELECT 1 FROM escolar.matricula m WHERE m.grupo_id = v.grupo_id AND m.estudiante_id = c.estudiante AND m.estado = 'activa') THEN
      v_estado := 'rechazada'; v_motivo := 'estudiante_no_matriculado';
    ELSIF c.valor IS NOT NULL AND (c.valor < v_min OR c.valor > v_max) THEN
      v_estado := 'rechazada'; v_motivo := 'fuera_de_escala';
    ELSE
      IF coalesce(c.version, 0) = 0 THEN
        INSERT INTO escolar.nota (actividad_id, estudiante_id, valor, actualizado_por)
        VALUES (c.actividad, c.estudiante, c.valor, (SELECT auth.uid()))
        ON CONFLICT (actividad_id, estudiante_id) DO NOTHING
        RETURNING * INTO v_actual;
      ELSE
        UPDATE escolar.nota n
        SET valor = c.valor, version = n.version + 1, actualizado_en = now(), actualizado_por = (SELECT auth.uid())
        WHERE n.actividad_id = c.actividad AND n.estudiante_id = c.estudiante AND n.version = c.version
        RETURNING * INTO v_actual;
      END IF;

      IF v_actual.actividad_id IS NULL THEN
        SELECT * INTO v_actual FROM escolar.nota n WHERE n.actividad_id = c.actividad AND n.estudiante_id = c.estudiante;
        -- Reenviar lo que ya quedo guardado (se perdio la respuesta) no es un conflicto.
        IF v_actual.valor IS DISTINCT FROM c.valor THEN
          v_estado := 'conflicto';
        END IF;
      END IF;
    END IF;

    v_salida := v_salida || jsonb_build_object('actividad', c.actividad, 'estudiante', c.estudiante, 'estado', v_estado, 'motivo', v_motivo,
      'valor', v_actual.valor, 'version', coalesce(v_actual.version, 0));
  END LOOP;

  RETURN v_salida;
END
$f$;

-- Crea (p_actividad NULL) o renombra una actividad.
CREATE OR REPLACE FUNCTION public.escolar_guardar_actividad(p_asignacion uuid, p_periodo uuid, p_componente uuid, p_nombre text, p_actividad uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v record;
  v_id uuid;
BEGIN
  SELECT * INTO v FROM escolar.permiso_asignacion(p_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF length(btrim(coalesce(p_nombre, ''))) NOT BETWEEN 1 AND 60 THEN
    RAISE EXCEPTION 'nombre_invalido' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.periodo p WHERE p.id = p_periodo AND p.anio_id = v.anio_id AND NOT p.cerrado) THEN
    RAISE EXCEPTION 'periodo_cerrado' USING ERRCODE = '22023';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM escolar.componente c WHERE c.id = p_componente AND c.institucion_id = v.institucion_id) THEN
    RAISE EXCEPTION 'componente_invalido' USING ERRCODE = '22023';
  END IF;

  IF p_actividad IS NULL THEN
    IF (SELECT count(*) FROM escolar.actividad a WHERE a.asignacion_id = p_asignacion AND a.periodo_id = p_periodo AND a.anulada_en IS NULL) >= 30 THEN
      RAISE EXCEPTION 'demasiadas_actividades' USING ERRCODE = '22023';
    END IF;
    INSERT INTO escolar.actividad (asignacion_id, periodo_id, componente_id, nombre, creada_por)
    VALUES (p_asignacion, p_periodo, p_componente, btrim(p_nombre), (SELECT auth.uid()))
    RETURNING id INTO v_id;
  ELSE
    UPDATE escolar.actividad a SET nombre = btrim(p_nombre), componente_id = p_componente
    WHERE a.id = p_actividad AND a.asignacion_id = p_asignacion AND a.periodo_id = p_periodo AND a.anulada_en IS NULL
    RETURNING a.id INTO v_id;
    IF v_id IS NULL THEN
      RAISE EXCEPTION 'actividad_no_existe' USING ERRCODE = '22023';
    END IF;
  END IF;
  RETURN v_id;
END
$f$;

-- Nada se borra: la actividad queda anulada, con sus notas, y se puede recuperar desde la base.
CREATE OR REPLACE FUNCTION public.escolar_anular_actividad(p_actividad uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_asignacion uuid;
  v_cerrado boolean;
  v record;
BEGIN
  SELECT a.asignacion_id, p.cerrado INTO v_asignacion, v_cerrado
  FROM escolar.actividad a JOIN escolar.periodo p ON p.id = a.periodo_id
  WHERE a.id = p_actividad AND a.anulada_en IS NULL;
  IF v_asignacion IS NULL THEN
    RAISE EXCEPTION 'actividad_no_existe' USING ERRCODE = '22023';
  END IF;
  SELECT * INTO v FROM escolar.permiso_asignacion(v_asignacion);
  IF NOT FOUND OR NOT v.puede_editar THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF v_cerrado THEN
    RAISE EXCEPTION 'periodo_cerrado' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.actividad SET anulada_en = now(), anulada_por = (SELECT auth.uid()) WHERE id = p_actividad;
END
$f$;

REVOKE ALL ON FUNCTION escolar.permiso_asignacion(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION escolar.registrar_cambio_de_nota() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.escolar_contexto() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_planilla(uuid, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_notas(uuid, jsonb) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_guardar_actividad(uuid, uuid, uuid, text, uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.escolar_anular_actividad(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_contexto() TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_planilla(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_notas(uuid, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_guardar_actividad(uuid, uuid, uuid, text, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_anular_actividad(uuid) TO authenticated;
