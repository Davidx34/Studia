-- 121: control academico — portal del estudiante. Sobre 106-120.
--   Una cuenta de estudiante vinculada a su ficha (escolar.persona.usuario_id) ve SOLO lo suyo: notas por asignatura (definitiva de cada periodo; la del periodo abierto es parcial
--   y se marca asi), las actividades del periodo abierto con su nota, asistencia, horario, sus docentes, citaciones propias y los avisos dirigidos a estudiantes.
--   No ve: observador, psicorientacion, ajustes de inclusion ni nada de otros estudiantes.
--   Avisos: nueva audiencia «estudiantes»; el personal tambien la ve (para saber que se publico).
-- Para deshacer: DROP FUNCTION public.escolar_mi_resumen(); restaurar escolar_avisos (118); ALTER TABLE escolar.aviso DROP CONSTRAINT aviso_audiencia_check,
--   ADD CONSTRAINT aviso_audiencia_check CHECK (audiencia IN ('todos','directivos','familias')).

ALTER TABLE escolar.aviso DROP CONSTRAINT IF EXISTS aviso_audiencia_check;
ALTER TABLE escolar.aviso ADD CONSTRAINT aviso_audiencia_check CHECK (audiencia IN ('todos', 'directivos', 'familias', 'estudiantes'));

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
      FROM escolar.aviso a WHERE a.institucion_id = p_institucion AND a.retirado_en IS NULL AND (a.audiencia IN ('todos', 'familias', 'estudiantes') OR v_directivo)
        AND (a.fecha_evento IS NULL OR a.fecha_evento >= (now() AT TIME ZONE 'America/Bogota')::date - 30)
      ORDER BY a.publicado_en DESC LIMIT 100) x));
END
$f$;

-- NULL si la cuenta no es de un estudiante con matricula activa.
CREATE OR REPLACE FUNCTION public.escolar_mi_resumen() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_est uuid;
  v_inst uuid;
  v_grupo uuid;
  v_anio uuid;
  v_apr smallint;
  v_hoy date := (now() AT TIME ZONE 'America/Bogota')::date;
BEGIN
  SELECT e.id, e.institucion_id, g.id, g.anio_id INTO v_est, v_inst, v_grupo, v_anio
  FROM escolar.persona e JOIN escolar.matricula m ON m.estudiante_id = e.id AND m.estado = 'activa'
  JOIN escolar.grupo g ON g.id = m.grupo_id JOIN escolar.anio_lectivo al ON al.id = g.anio_id AND al.activo
  WHERE e.usuario_id = (SELECT auth.uid()) ORDER BY e.created_at LIMIT 1;
  IF v_est IS NULL THEN
    RETURN NULL;
  END IF;
  SELECT i.nota_aprobacion INTO v_apr FROM escolar.institucion i WHERE i.id = v_inst;
  RETURN jsonb_build_object(
    'yo', (SELECT jsonb_build_object('id', e.id, 'nombre', e.nombres || ' ' || e.apellidos, 'grupo', g.grado::text || g.letra, 'grado', g.grado,
             'institucion', jsonb_build_object('id', i.id, 'nombre', i.nombre, 'color', i.color, 'logo_url', i.logo_url), 'nota_aprobacion', i.nota_aprobacion, 'anio', al.anio)
           FROM escolar.persona e, escolar.grupo g JOIN escolar.anio_lectivo al ON al.id = g.anio_id, escolar.institucion i WHERE e.id = v_est AND g.id = v_grupo AND i.id = v_inst),
    'niveles', (SELECT coalesce(jsonb_agg(jsonb_build_object('nombre', n.nombre, 'sigla', n.sigla, 'desde', n.desde) ORDER BY n.desde), '[]'::jsonb) FROM escolar.nivel_desempeno n WHERE n.institucion_id = v_inst),
    'periodos', (SELECT coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'nombre', p.nombre, 'cerrado', p.cerrado) ORDER BY p.numero), '[]'::jsonb) FROM escolar.periodo p WHERE p.anio_id = v_anio),
    'materias', (SELECT coalesce(jsonb_agg(jsonb_build_object(
        'asignatura', sub.nombre,
        'docente', nullif(btrim(coalesce(d.nombres, '') || ' ' || coalesce(d.apellidos, '')), ''),
        'periodos', (SELECT coalesce(jsonb_agg(jsonb_build_object('numero', p.numero, 'cerrado', p.cerrado, 'valor', f.valor,
                       'nivel', (SELECT n.nombre FROM escolar.nivel_desempeno n WHERE n.institucion_id = v_inst AND n.desde <= f.valor ORDER BY n.desde DESC LIMIT 1), 'aprobada', f.valor >= v_apr) ORDER BY p.numero), '[]'::jsonb)
                     FROM escolar.periodo p CROSS JOIN LATERAL (SELECT x.valor FROM escolar.definitivas_periodo(p.id, ARRAY[s.id]) x WHERE x.estudiante_id = v_est) f WHERE p.anio_id = v_anio),
        'actividades', (SELECT coalesce(jsonb_agg(jsonb_build_object('periodo', p.numero, 'nombre', a.nombre, 'componente', c.nombre, 'valor', n.valor) ORDER BY p.numero, a.creada_en), '[]'::jsonb)
                        FROM escolar.actividad a JOIN escolar.periodo p ON p.id = a.periodo_id AND NOT p.cerrado LEFT JOIN escolar.componente c ON c.id = a.componente_id
                        LEFT JOIN escolar.nota n ON n.actividad_id = a.id AND n.estudiante_id = v_est WHERE a.asignacion_id = s.id AND a.anulada_en IS NULL)
      ) ORDER BY sub.orden, sub.nombre), '[]'::jsonb)
      FROM escolar.asignacion s JOIN escolar.asignatura sub ON sub.id = s.asignatura_id LEFT JOIN escolar.persona d ON d.id = s.docente_id WHERE s.grupo_id = v_grupo),
    'asistencia', (SELECT jsonb_build_object('clases', count(*), 'asistio', count(*) FILTER (WHERE a.estado = 'asistio'), 'falto', count(*) FILTER (WHERE a.estado = 'falto'),
        'retardo', count(*) FILTER (WHERE a.estado = 'retardo'), 'evasion', count(*) FILTER (WHERE a.estado = 'evasion'),
        'sin_justificar', count(*) FILTER (WHERE a.estado <> 'asistio' AND a.justificacion IS NULL))
      FROM escolar.asistencia a JOIN escolar.sesion_clase sc ON sc.id = a.sesion_id JOIN escolar.asignacion s ON s.id = sc.asignacion_id JOIN escolar.grupo g ON g.id = s.grupo_id AND g.anio_id = v_anio
      WHERE a.estudiante_id = v_est),
    'horario', (SELECT coalesce(jsonb_agg(jsonb_build_object('dia', h.dia, 'hora', h.hora, 'asignatura', sub.nombre) ORDER BY h.dia, h.hora), '[]'::jsonb)
      FROM escolar.horario h JOIN escolar.asignacion s ON s.id = h.asignacion_id JOIN escolar.asignatura sub ON sub.id = s.asignatura_id WHERE h.grupo_id = v_grupo),
    'citaciones', (SELECT coalesce(jsonb_agg(jsonb_build_object('motivo', c.motivo, 'fecha_cita', c.fecha_cita, 'estado', c.estado) ORDER BY c.creada_en DESC), '[]'::jsonb)
      FROM escolar.citacion c WHERE c.estudiante_id = v_est AND c.estado <> 'anulada'),
    'avisos', (SELECT coalesce(jsonb_agg(jsonb_build_object('titulo', a.titulo, 'cuerpo', a.cuerpo, 'fecha_evento', a.fecha_evento, 'publicado_en', a.publicado_en) ORDER BY a.publicado_en DESC), '[]'::jsonb)
      FROM (SELECT * FROM escolar.aviso x WHERE x.institucion_id = v_inst AND x.audiencia = 'estudiantes' AND x.retirado_en IS NULL
              AND (x.fecha_evento IS NULL OR x.fecha_evento >= v_hoy - 30) ORDER BY x.publicado_en DESC LIMIT 30) a));
END
$f$;

REVOKE ALL ON FUNCTION public.escolar_mi_resumen() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_mi_resumen() TO authenticated;
REVOKE ALL ON FUNCTION public.escolar_avisos(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_avisos(uuid) TO authenticated;
