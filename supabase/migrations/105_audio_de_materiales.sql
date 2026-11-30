-- 105: audio de los materiales generado con IA (audiolibro).
--
-- El profesor genera el audio de un material con una o varias voces; se guarda por partes (bloques) para poder continuar si el proveedor frena por limite de uso.
-- Mismas reglas de lectura que el material: sus estudiantes inscritos y su profesor. Solo el SERVIDOR escribe (llave de servicio, despues de comprobar que el material es del profesor).
-- Aditiva: sin esta migracion la app sigue usando la voz del navegador.
-- Para deshacer: DROP TABLE public.material_audio; y borrar el bucket «material-audio» (primero sus archivos).

CREATE TABLE IF NOT EXISTS public.material_audio (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  material_id   uuid NOT NULL REFERENCES public.teaching_materials(id) ON DELETE CASCADE,
  classroom_id  uuid NOT NULL REFERENCES public.classrooms(id) ON DELETE CASCADE,
  voice         text NOT NULL CHECK (voice ~ '^[A-Za-z]{2,30}$'),
  block_index   int  NOT NULL CHECK (block_index >= 0),
  total_blocks  int  NOT NULL CHECK (total_blocks > 0),
  title         text NOT NULL DEFAULT '',
  content       text NOT NULL,
  text_hash     text NOT NULL,
  storage_path  text NOT NULL,
  seconds       numeric(8,1) NOT NULL DEFAULT 0,
  bytes         int NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (material_id, voice, block_index)
);

CREATE INDEX IF NOT EXISTS idx_material_audio_classroom ON public.material_audio(classroom_id);

ALTER TABLE public.material_audio ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.material_audio FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.material_audio TO authenticated;
GRANT ALL ON public.material_audio TO service_role;

DROP POLICY IF EXISTS material_audio_select ON public.material_audio;
CREATE POLICY material_audio_select ON public.material_audio
  FOR SELECT TO authenticated
  USING (
    EXISTS (SELECT 1 FROM public.teaching_materials tm WHERE tm.id = material_audio.material_id AND tm.teacher_id = (SELECT auth.uid()))
    OR EXISTS (
      SELECT 1 FROM public.teaching_materials tm
      JOIN public.class_enrollments ce ON ce.classroom_id = tm.classroom_id
      WHERE tm.id = material_audio.material_id AND ce.student_id = (SELECT auth.uid())
    )
  );

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('material-audio', 'material-audio', false, 10485760, ARRAY['audio/mpeg'])
ON CONFLICT (id) DO NOTHING;

-- Los archivos viven en <clase>/<material>/<voz>/<parte>.mp3. Solo lectura para las personas de la clase.
DROP POLICY IF EXISTS material_audio_files_read ON storage.objects;
CREATE POLICY material_audio_files_read ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'material-audio' AND (
      (storage.foldername(name))[1] IN (SELECT id::text FROM public.classrooms WHERE teacher_id = (SELECT auth.uid()))
      OR (storage.foldername(name))[1] IN (SELECT classroom_id::text FROM public.class_enrollments WHERE student_id = (SELECT auth.uid()))
    )
  );
