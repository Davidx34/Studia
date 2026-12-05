-- 132: la memoria de la clase se construye y actualiza sola, 5 minutos despues de la ultima interaccion (pedido del dueño, 2026-12-05).
--   class_memory_queue: una fila por clase pendiente. Cada interaccion (crear la clase, materiales, notas, revisiones del profesor) corre due_at a now() + 5 min y reinicia los intentos.
--   pg_cron mira cada minuto y, solo si hay algo vencido, llama a /api/memory/auto con una llave aleatoria que vive en una tabla solo de servidor (no hay que configurar variables).
-- Para deshacer: SELECT cron.unschedule('class-memory-auto'); DROP FUNCTION public.queue_class_memory(uuid) CASCADE; DROP FUNCTION public.queue_class_memory_trg() CASCADE; DROP TABLE public.class_memory_queue, public.class_memory_auto_key;

CREATE TABLE IF NOT EXISTS public.class_memory_queue (
  classroom_id uuid PRIMARY KEY REFERENCES public.classrooms(id) ON DELETE CASCADE,
  due_at       timestamptz NOT NULL,
  attempts     integer NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_class_memory_queue_due ON public.class_memory_queue (due_at);

CREATE TABLE IF NOT EXISTS public.class_memory_auto_key (
  id    boolean PRIMARY KEY DEFAULT true CHECK (id),
  token text NOT NULL
);
INSERT INTO public.class_memory_auto_key (token) VALUES (replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')) ON CONFLICT DO NOTHING;

ALTER TABLE public.class_memory_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.class_memory_auto_key ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.class_memory_queue, public.class_memory_auto_key FROM anon, authenticated;

-- El SELECT contra classrooms evita fallar cuando el disparo viene del borrado en cascada de la propia clase.
CREATE OR REPLACE FUNCTION public.queue_class_memory(p_classroom_id uuid) RETURNS void
LANGUAGE sql SECURITY DEFINER SET search_path = '' AS $f$
  INSERT INTO public.class_memory_queue (classroom_id, due_at)
  SELECT c.id, now() + interval '5 minutes' FROM public.classrooms c WHERE c.id = p_classroom_id
  ON CONFLICT (classroom_id) DO UPDATE SET due_at = EXCLUDED.due_at, attempts = 0;
$f$;
REVOKE ALL ON FUNCTION public.queue_class_memory(uuid) FROM PUBLIC, anon, authenticated;

-- Un fallo al encolar nunca debe impedir la accion del profesor.
CREATE OR REPLACE FUNCTION public.queue_class_memory_trg() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $f$
DECLARE r jsonb := to_jsonb(CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END);
BEGIN
  BEGIN
    PERFORM public.queue_class_memory(CASE TG_TABLE_NAME
      WHEN 'classrooms' THEN (r->>'id')::uuid
      WHEN 'lesson_questions' THEN (SELECT m.classroom_id FROM public.content_modules m WHERE m.id = (r->>'module_id')::uuid)
      ELSE (r->>'classroom_id')::uuid
    END);
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'queue_class_memory: %', SQLERRM;
  END;
  RETURN NULL;
END
$f$;
REVOKE ALL ON FUNCTION public.queue_class_memory_trg() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS classrooms_queue_memory ON public.classrooms;
CREATE TRIGGER classrooms_queue_memory AFTER INSERT ON public.classrooms FOR EACH ROW EXECUTE FUNCTION public.queue_class_memory_trg();
DROP TRIGGER IF EXISTS teaching_materials_queue_memory ON public.teaching_materials;
CREATE TRIGGER teaching_materials_queue_memory AFTER INSERT OR DELETE OR UPDATE OF processing_status ON public.teaching_materials FOR EACH ROW EXECUTE FUNCTION public.queue_class_memory_trg();
DROP TRIGGER IF EXISTS ai_class_notes_queue_memory ON public.ai_class_notes;
CREATE TRIGGER ai_class_notes_queue_memory AFTER INSERT OR UPDATE ON public.ai_class_notes FOR EACH ROW EXECUTE FUNCTION public.queue_class_memory_trg();
DROP TRIGGER IF EXISTS lesson_questions_queue_memory ON public.lesson_questions;
CREATE TRIGGER lesson_questions_queue_memory AFTER UPDATE OF review_status ON public.lesson_questions FOR EACH ROW WHEN (NEW.reviewed_by = 'teacher') EXECUTE FUNCTION public.queue_class_memory_trg();

-- Las clases que ya tienen materiales listos entran a la cola una vez.
INSERT INTO public.class_memory_queue (classroom_id, due_at)
SELECT DISTINCT t.classroom_id, now() FROM public.teaching_materials t WHERE t.processing_status = 'completed' AND t.classroom_id IS NOT NULL
ON CONFLICT DO NOTHING;

SELECT cron.schedule(
  'class-memory-auto',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://studia-theta.vercel.app/api/memory/auto',
    headers := jsonb_build_object('Authorization', 'Bearer ' || (SELECT token FROM public.class_memory_auto_key), 'Content-Type', 'application/json'),
    body := '{}'::jsonb
  )
  WHERE EXISTS (SELECT 1 FROM public.class_memory_queue WHERE due_at <= now() AND attempts < 5);
  $$
);
