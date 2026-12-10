-- Cada cuenta queda registrada a un colegio y la app se ambienta con sus colores y escudo. Primer colegio: New England School (NES).
-- Revertir: DROP FUNCTION public.escolar_mi_colegio(); DROP TABLE escolar.cuenta_colegio; ALTER TABLE escolar.institucion DROP COLUMN color_secundario;
--   y devolver nombre 'Colegio de Demostración', lema 'Datos ficticios para probar el sistema', color y logo_url a NULL.

ALTER TABLE escolar.institucion ADD COLUMN IF NOT EXISTS color_secundario text CHECK (color_secundario IS NULL OR color_secundario ~ '^#[0-9a-fA-F]{6}$');

-- Sin politicas: solo se lee con la funcion de abajo y solo la escribe el administrador (nadie se cambia de colegio solo).
CREATE TABLE IF NOT EXISTS escolar.cuenta_colegio (
  usuario_id     uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  institucion_id uuid NOT NULL REFERENCES escolar.institucion(id) ON DELETE CASCADE,
  creada_en      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE escolar.cuenta_colegio ENABLE ROW LEVEL SECURITY;
CREATE INDEX IF NOT EXISTS cuenta_colegio_institucion ON escolar.cuenta_colegio (institucion_id);

-- El registro manda; sin registro, se deduce del cargo, la matricula o el acudiente.
CREATE OR REPLACE FUNCTION public.escolar_mi_colegio() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $f$
  SELECT jsonb_build_object('id', i.id, 'nombre', i.nombre, 'lema', i.lema, 'logo_url', i.logo_url, 'color', i.color, 'color_secundario', i.color_secundario)
  FROM (
    SELECT c.institucion_id, 1 AS orden FROM escolar.cuenta_colegio c WHERE c.usuario_id = (SELECT auth.uid())
    UNION ALL SELECT m.institucion_id, 2 FROM escolar.membresia m WHERE m.usuario_id = (SELECT auth.uid())
    UNION ALL SELECT p.institucion_id, 3 FROM escolar.persona p WHERE p.usuario_id = (SELECT auth.uid())
    UNION ALL SELECT e.institucion_id, 4 FROM escolar.acudiente a JOIN escolar.persona e ON e.id = a.estudiante_id WHERE a.usuario_id = (SELECT auth.uid()) AND a.anulado_en IS NULL
  ) mio
  JOIN escolar.institucion i ON i.id = mio.institucion_id
  ORDER BY mio.orden LIMIT 1
$f$;
REVOKE ALL ON FUNCTION public.escolar_mi_colegio() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.escolar_mi_colegio() TO authenticated;

-- El colegio que ya tenia las cuentas pasa a ser NES (sigue marcado como datos de prueba).
UPDATE escolar.institucion SET nombre = 'New England School', lema = NULL, color = '#004890', color_secundario = '#c81018',
  logo_url = 'https://studia-theta.vercel.app/colegios/nes.png'
WHERE id = 'd0000000-0000-4000-8000-000000000001';

INSERT INTO escolar.cuenta_colegio (usuario_id, institucion_id)
SELECT u.id, i.id FROM auth.users u CROSS JOIN escolar.institucion i WHERE i.id = 'd0000000-0000-4000-8000-000000000001'
ON CONFLICT (usuario_id) DO NOTHING;
