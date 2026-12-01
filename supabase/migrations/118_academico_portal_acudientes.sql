-- 118: control academico — portal de acudientes (familias). Sobre 106-117.
--   Un acudiente (ficha del estudiante) se vincula a una cuenta de Stud.ia por correo (coordinacion o secretaria). Con esa cuenta ve, SOLO de su acudido:
--   definitivas de los periodos CERRADOS (las congeladas, ya revisadas), asistencia y novedades, citaciones y avisos para familias.
--   Tambien puede presentar una PQR sobre su acudido y ver su estado y las respuestas (no las notas internas de tramite).
--   Nunca ve: observador, psicorientacion, notas de periodos abiertos, ni datos de otros estudiantes.
-- Para deshacer: DROP FUNCTION public.escolar_vincular_acudiente(uuid, text), public.escolar_acudientes_acceso(uuid), public.escolar_familia(), public.escolar_familia_estudiante(uuid),
--   public.escolar_familia_pqr_crear(uuid, text, text, text), public.escolar_familia_pqr_lista(); DROP FUNCTION escolar.es_acudiente_de(uuid);
--   restaurar escolar_avisos (116); ALTER TABLE escolar.aviso DROP CONSTRAINT aviso_audiencia_check, ADD CHECK (audiencia IN ('todos','directivos')); ALTER TABLE escolar.acudiente DROP COLUMN usuario_id.

ALTER TABLE escolar.acudiente ADD COLUMN IF NOT EXISTS usuario_id uuid;
CREATE INDEX IF NOT EXISTS idx_acudiente_usuario ON escolar.acudiente(usuario_id) WHERE usuario_id IS NOT NULL AND anulado_en IS NULL;

ALTER TABLE escolar.aviso DROP CONSTRAINT IF EXISTS aviso_audiencia_check;
ALTER TABLE escolar.aviso ADD CONSTRAINT aviso_audiencia_check CHECK (audiencia IN ('todos', 'directivos', 'familias'));

-- El personal ve tambien lo dirigido a las familias (para saber que se publico).
CREATE OR REPLACE FUNCTION public.escolar_avisos(p_institucion uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_directivo boolean;
BEGIN
  IF NOT escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria', 'docente', 'orientador']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  v_directivo := escolar.tiene_rol(p_institucion, ARRAY['rector', 'coordinador', 'secretaria']);
  RETURN jsonb_build_object(
    'puede_publicar', v_directivo,
    'avisos', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.publicado_en DESC), '[]'::jsonb) FROM (
      SELECT a.id, a.titulo, a.cuerpo, a.audiencia, a.fecha_evento, a.publicado_en, (SELECT p.full_name FROM public.profiles p WHERE p.id = a.publicado_por) AS quien
      FROM escolar.aviso a WHERE a.institucion_id = p_institucion AND a.retirado_en IS NULL AND (a.audiencia IN ('todos', 'familias') OR v_directivo)
        AND (a.fecha_evento IS NULL OR a.fecha_evento >= (now() AT TIME ZONE 'America/Bogota')::date - 30)
      ORDER BY a.publicado_en DESC LIMIT 100) x));
END
$f$;

CREATE OR REPLACE FUNCTION escolar.es_acudiente_de(p_estudiante uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT EXISTS (SELECT 1 FROM escolar.acudiente a WHERE a.estudiante_id = p_estudiante AND a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL)
$f$;

-- Coordinacion o secretaria vinculan (o desvinculan, con correo vacio) a un acudiente con una cuenta existente.
CREATE OR REPLACE FUNCTION public.escolar_vincular_acudiente(p_acudiente uuid, p_correo text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_institucion uuid;
  v_estudiante uuid;
  v_usuario uuid;
BEGIN
  SELECT e.institucion_id, a.estudiante_id INTO v_institucion, v_estudiante
  FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id WHERE a.id = p_acudiente AND a.anulado_en IS NULL;
  IF v_institucion IS NULL OR NOT escolar.tiene_rol(v_institucion, ARRAY['coordinador', 'secretaria']) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF btrim(coalesce(p_correo, '')) = '' THEN
    UPDATE escolar.acudiente x SET usuario_id = NULL WHERE x.id = p_acudiente;
    RETURN;
  END IF;
  SELECT p.id INTO v_usuario FROM public.profiles p WHERE lower(p.email) = lower(btrim(p_correo));
  -- La misma respuesta si no existe o es la cuenta del propio estudiante.
  IF v_usuario IS NULL OR EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = v_estudiante AND e.usuario_id = v_usuario) THEN
    RAISE EXCEPTION 'cuenta_no_disponible' USING ERRCODE = '22023';
  END IF;
  UPDATE escolar.acudiente x SET usuario_id = v_usuario WHERE x.id = p_acudiente;
END
$f$;

-- Para la ficha: cuales acudientes ya tienen cuenta vinculada.
CREATE OR REPLACE FUNCTION public.escolar_acudientes_acceso(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM escolar.persona e WHERE e.id = p_estudiante AND escolar.tiene_rol(e.institucion_id, ARRAY['coordinador', 'secretaria'])) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  RETURN (SELECT coalesce(jsonb_object_agg(a.id, a.usuario_id IS NOT NULL), '{}'::jsonb) FROM escolar.acudiente a WHERE a.estudiante_id = p_estudiante AND a.anulado_en IS NULL);
END
$f$;

-- Los acudidos de quien consulta.
CREATE OR REPLACE FUNCTION public.escolar_familia() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'nombre', e.apellidos || ' ' || e.nombres, 'acudiente', a.nombre, 'parentesco', a.parentesco,
    'institucion', jsonb_build_object('id', i.id, 'nombre', i.nombre, 'color', i.color, 'logo_url', i.logo_url),
    'grupo', (SELECT g.grado::text || g.letra FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
              WHERE m.estudiante_id = e.id AND m.estado = 'activa' LIMIT 1)) ORDER BY e.apellidos, e.nombres), '[]'::jsonb)
  FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id JOIN escolar.institucion i ON i.id = e.institucion_id
  WHERE a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL
$f$;

CREATE OR REPLACE FUNCTION public.escolar_familia_estudiante(p_estudiante uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
  v_grupo uuid;
  v_anio uuid;
  v_asig uuid[];
  v_umbral smallint;
BEGIN
  IF NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  SELECT g.id, g.anio_id INTO v_grupo, v_anio FROM escolar.matricula m JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
    WHERE m.estudiante_id = p_estudiante AND m.estado = 'activa' LIMIT 1;
  SELECT array_agg(s.id) INTO v_asig FROM escolar.asignacion s WHERE s.grupo_id = v_grupo;
  SELECT i.umbral_citacion INTO v_umbral FROM escolar.institucion i WHERE i.id = v_inst;
  RETURN jsonb_build_object(
    'umbral', v_umbral,
    'periodos', (SELECT coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'nombre', p.nombre, 'materias', (
        SELECT coalesce(jsonb_agg(jsonb_build_object('asignatura', sub.nombre, 'valor', d.valor, 'nivel', (SELECT n.nombre FROM escolar.nivel_desempeno n WHERE n.institucion_id = v_inst AND n.desde <= d.valor ORDER BY n.desde DESC LIMIT 1),
                 'aprobada', d.valor >= (SELECT i.nota_aprobacion FROM escolar.institucion i WHERE i.id = v_inst)) ORDER BY sub.orden, sub.nombre), '[]'::jsonb)
        FROM escolar.definitivas_periodo(p.id, coalesce(v_asig, ARRAY[]::uuid[])) d JOIN escolar.asignacion s ON s.id = d.asignacion_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id
        WHERE d.estudiante_id = p_estudiante)) ORDER BY p.numero), '[]'::jsonb)
      FROM escolar.periodo p WHERE p.anio_id = v_anio AND p.cerrado),
    'asistencia', (SELECT jsonb_build_object('clases', count(*), 'asistio', count(*) FILTER (WHERE a.estado = 'asistio'), 'falto', count(*) FILTER (WHERE a.estado = 'falto'),
        'retardo', count(*) FILTER (WHERE a.estado = 'retardo'), 'evasion', count(*) FILTER (WHERE a.estado = 'evasion'),
        'sin_justificar', count(*) FILTER (WHERE a.estado <> 'asistio' AND a.justificacion IS NULL))
      FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id JOIN escolar.asignacion s ON s.id = sc.asignacion_id JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      WHERE a.estudiante_id = p_estudiante),
    'novedades', (SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x.fecha DESC, x.hora DESC), '[]'::jsonb) FROM (
      SELECT sc.fecha, sc.hora, sub.nombre AS asignatura, a.estado, a.justificacion IS NOT NULL AS justificada
      FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id JOIN escolar.asignacion s ON s.id = sc.asignacion_id JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE a.estudiante_id = p_estudiante AND a.estado <> 'asistio' ORDER BY sc.fecha DESC, sc.hora DESC LIMIT 20) x),
    'citaciones', (SELECT coalesce(jsonb_agg(jsonb_build_object('motivo', c.motivo, 'fecha_cita', c.fecha_cita, 'estado', c.estado) ORDER BY c.creada_en DESC), '[]'::jsonb)
      FROM escolar.citacion c WHERE c.estudiante_id = p_estudiante AND c.estado <> 'anulada'),
    'avisos', (SELECT coalesce(jsonb_agg(jsonb_build_object('titulo', a.titulo, 'cuerpo', a.cuerpo, 'fecha_evento', a.fecha_evento, 'publicado_en', a.publicado_en) ORDER BY a.publicado_en DESC), '[]'::jsonb)
      FROM (SELECT * FROM escolar.aviso x WHERE x.institucion_id = v_inst AND x.audiencia = 'familias' AND x.retirado_en IS NULL
              AND (x.fecha_evento IS NULL OR x.fecha_evento >= (now() AT TIME ZONE 'America/Bogota')::date - 30) ORDER BY x.publicado_en DESC LIMIT 30) a));
END
$f$;

-- La familia presenta una PQR sobre su acudido. Tope de 5 en 24 horas por cuenta.
CREATE OR REPLACE FUNCTION public.escolar_familia_pqr_crear(p_estudiante uuid, p_tipo text, p_asunto text, p_detalle text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_inst uuid;
  v_ac record;
  v_id uuid;
BEGIN
  IF NOT escolar.es_acudiente_de(p_estudiante) THEN
    RAISE EXCEPTION 'sin_permiso' USING ERRCODE = '42501';
  END IF;
  IF p_tipo NOT IN ('peticion', 'queja', 'reclamo', 'sugerencia') OR length(btrim(coalesce(p_asunto, ''))) NOT BETWEEN 5 AND 150 OR length(btrim(coalesce(p_detalle, ''))) NOT BETWEEN 10 AND 4000 THEN
    RAISE EXCEPTION 'datos_invalidos' USING ERRCODE = '22023';
  END IF;
  IF (SELECT count(*) FROM escolar.pqr q WHERE q.creada_por = (SELECT auth.uid()) AND q.creada_en > now() - interval '24 hours') >= 5 THEN
    RAISE EXCEPTION 'demasiadas' USING ERRCODE = '22023';
  END IF;
  SELECT e.institucion_id INTO v_inst FROM escolar.persona e WHERE e.id = p_estudiante;
  SELECT a.nombre, a.correo INTO v_ac FROM escolar.acudiente a WHERE a.estudiante_id = p_estudiante AND a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL LIMIT 1;
  INSERT INTO escolar.pqr (institucion_id, tipo, asunto, detalle, solicitante, contacto, estudiante_id, vence, creada_por)
  VALUES (v_inst, p_tipo, btrim(p_asunto), btrim(p_detalle), CASE WHEN length(btrim(coalesce(v_ac.nombre, ''))) >= 3 THEN left(btrim(v_ac.nombre), 120) ELSE 'Acudiente' END, left(coalesce(v_ac.correo, ''), 120), p_estudiante,
          (now() AT TIME ZONE 'America/Bogota')::date + (SELECT i.dias_pqr FROM escolar.institucion i WHERE i.id = v_inst), (SELECT auth.uid()))
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;

-- Las PQR que la familia presento: estado, vencimiento y las respuestas (no las notas de tramite).
CREATE OR REPLACE FUNCTION public.escolar_familia_pqr_lista() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', q.id, 'tipo', q.tipo, 'asunto', q.asunto, 'detalle', q.detalle, 'estado', q.estado, 'vence', q.vence, 'creada_en', q.creada_en,
    'estudiante', (SELECT e.apellidos || ' ' || e.nombres FROM escolar.persona e WHERE e.id = q.estudiante_id),
    'respuestas', (SELECT coalesce(jsonb_agg(jsonb_build_object('texto', g.texto, 'en', g.en) ORDER BY g.id), '[]'::jsonb) FROM escolar.pqr_gestion g WHERE g.pqr_id = q.id AND g.estado IN ('respondida', 'cerrada'))) ORDER BY q.creada_en DESC), '[]'::jsonb)
  FROM escolar.pqr q WHERE q.creada_por = (SELECT auth.uid())
$f$;

REVOKE ALL ON FUNCTION escolar.es_acudiente_de(uuid) FROM PUBLIC, anon, authenticated;
DO $g$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['public.escolar_avisos(uuid)', 'public.escolar_vincular_acudiente(uuid, text)', 'public.escolar_acudientes_acceso(uuid)', 'public.escolar_familia()',
                           'public.escolar_familia_estudiante(uuid)', 'public.escolar_familia_pqr_crear(uuid, text, text, text)', 'public.escolar_familia_pqr_lista()'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon', f);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', f);
  END LOOP;
END $g$;
