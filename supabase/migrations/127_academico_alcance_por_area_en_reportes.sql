-- 127: control academico — el coordinador con areas ve SOLO sus areas tambien en reportes, consolidado y panorama de aprendizaje; y la lista de riesgo
--   del seguimiento deja de salir vacia cuando su alcance tiene una sola materia. Sobre 106-126.
--   Son parches puntuales sobre las funciones vigentes (107/112, 117, 124). Cada parche exige encontrar su texto: si no, la migracion falla entera.
--   Consolidado: agrega 'parcial' (true si no se ven todas las materias); con alcance parcial el promedio, el puesto y las perdidas son solo de esas materias.
--   Seguimiento: el minimo de materias perdidas para estar en riesgo es 2, o 1 si el alcance tiene una sola materia; se devuelve en 'minimo'.
-- Para deshacer: volver a ejecutar las definiciones de escolar_resumen (111), escolar_consolidado (112), escolar_panorama_aprendizaje (117) y escolar_coordinacion (124).

DO $m$
DECLARE
  v_ve constant text := $v$escolar.tiene_rol(p_institucion, ARRAY['rector','secretaria']) OR escolar.coordina(p_institucion, s.asignatura_id)$v$;
  v_min constant text := $v$(SELECT least(2, greatest(1, count(DISTINCT x.asignatura_id))) FROM escolar.asignacion x WHERE x.id = ANY (v_ids))$v$;
  d text;
  n text;
BEGIN
  -- Reportes
  d := pg_get_functiondef('public.escolar_resumen(uuid, uuid)'::regprocedure);
  n := replace(d, 'WHERE v_todo OR d.usuario_id = (SELECT auth.uid())', 'WHERE d.usuario_id = (SELECT auth.uid()) OR ' || v_ve);
  IF n = d THEN RAISE EXCEPTION 'parche resumen no aplicado'; END IF;
  EXECUTE n;

  -- Consolidado
  d := pg_get_functiondef('public.escolar_consolidado(uuid, uuid)'::regprocedure);
  n := regexp_replace(d, '(JOIN escolar\.asignatura sub ON sub\.id = s\.asignatura_id)(\),\s*notas AS)', '\1 WHERE ' || v_ve || '\2');
  IF n = d THEN RAISE EXCEPTION 'parche consolidado (cursos) no aplicado'; END IF;
  d := n;
  n := replace(d, $v$jsonb_build_object('asignaturas',$v$, $v$jsonb_build_object('parcial', EXISTS (SELECT 1 FROM escolar.asignatura a WHERE a.institucion_id = p_institucion AND NOT EXISTS (SELECT 1 FROM cursos c2 WHERE c2.nombre = a.nombre)), 'asignaturas',$v$);
  IF n = d THEN RAISE EXCEPTION 'parche consolidado (parcial) no aplicado'; END IF;
  EXECUTE n;

  -- Panorama de aprendizaje
  d := pg_get_functiondef('public.escolar_panorama_aprendizaje(uuid)'::regprocedure);
  n := regexp_replace(d, '(JOIN escolar\.asignatura sub ON sub\.id = s\.asignatura_id)(\s*\),\s*mod AS)', '\1 WHERE ' || v_ve || '\2');
  IF n = d THEN RAISE EXCEPTION 'parche panorama no aplicado'; END IF;
  EXECUTE n;

  -- Seguimiento: riesgo
  d := pg_get_functiondef('public.escolar_coordinacion(uuid, uuid)'::regprocedure);
  n := replace(d, 'HAVING count(*) FILTER (WHERE d.valor < v_apr) >= 2', 'HAVING count(*) FILTER (WHERE d.valor < v_apr) >= ' || v_min);
  IF n = d THEN RAISE EXCEPTION 'parche coordinacion (riesgo) no aplicado'; END IF;
  d := n;
  n := regexp_replace(d, 'jsonb_build_object\(\s*''alcance'',', 'jsonb_build_object(''minimo'', ' || v_min || ', ''alcance'',');
  IF n = d THEN RAISE EXCEPTION 'parche coordinacion (minimo) no aplicado'; END IF;
  EXECUTE n;
END
$m$;
