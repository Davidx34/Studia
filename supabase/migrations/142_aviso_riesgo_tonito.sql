-- 142: aviso a orientacion cuando Tonito detecta que un estudiante pide ayuda de un adulto (hacerse daño, maltrato, abuso, amenaza).
--   Crea una remision en Psicorientacion (114): el motivo lo ven orientacion y quien remitio; coordinacion y rectoria ven que existe, sin contenido.
--   Solo la llama el servidor de la app con la llave de servicio (nadie puede crear avisos desde el navegador). No repite el mismo aviso en 24 horas.
-- Para deshacer: DROP FUNCTION public.escolar_aviso_riesgo(uuid, text);

CREATE OR REPLACE FUNCTION public.escolar_aviso_riesgo(p_usuario uuid, p_categoria text) RETURNS uuid
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = '' AS $f$
DECLARE
  v_est uuid;
  v_inst uuid;
  v_id uuid;
BEGIN
  IF p_categoria NOT IN ('hacerse daño o no querer vivir', 'maltrato en casa o en otro lugar', 'abuso', 'amenazas') THEN
    RAISE EXCEPTION 'categoria_invalida' USING ERRCODE = '22023';
  END IF;
  SELECT e.id, e.institucion_id INTO v_est, v_inst FROM escolar.persona e WHERE e.usuario_id = p_usuario ORDER BY e.created_at LIMIT 1;
  IF v_est IS NULL THEN
    RETURN NULL;
  END IF;
  IF EXISTS (SELECT 1 FROM escolar.remision r WHERE r.estudiante_id = v_est AND r.remitida_por = p_usuario AND r.estado <> 'cerrada'
             AND r.motivo LIKE '[Aviso automático de Toñito]%' AND r.creada_en > now() - interval '24 hours') THEN
    RETURN NULL;
  END IF;
  INSERT INTO escolar.remision (institucion_id, estudiante_id, motivo, remitida_por)
  VALUES (v_inst, v_est, '[Aviso automático de Toñito] En el chat con Toñito, el estudiante escribió algo relacionado con: ' || p_categoria
    || '. Toñito no consultó a la IA: le respondió que hable hoy con un adulto de confianza y le dio las líneas 123 y 141. Conviene hablar con el estudiante hoy mismo, con calma y sin presionarlo.', p_usuario)
  RETURNING id INTO v_id;
  RETURN v_id;
END
$f$;
REVOKE ALL ON FUNCTION public.escolar_aviso_riesgo(uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.escolar_aviso_riesgo(uuid, text) TO service_role;
