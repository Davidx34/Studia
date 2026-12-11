// Lo que la clase ya tiene, para que la IA desarrolle el plan sobre contenido real y no por el nombre del curso: temas de los materiales procesados, guia y examen final CONFIRMADOS por el
// profesor, y los modulos reales. Lo carga el servidor con la llave de servicio filtrando por la clase (el navegador no puede mandar esto); un fallo al leer una parte la deja vacia, no rompe.

import { parseAnalysis } from '@/lib/courseSources/analysis';
import type { ClassContext } from './generate';

const uniq = (xs: string[], cap: number) => Array.from(new Set(xs.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))).slice(0, cap);

export async function loadClassContext(db: any, classroomId: string): Promise<ClassContext> {
  const safe = async <T>(f: () => PromiseLike<{ data: T | null; error?: unknown }>): Promise<T | null> => {
    try {
      const { data, error } = await f();
      return error ? null : data;
    } catch {
      return null;
    }
  };

  const [materials, modules, sources] = await Promise.all([
    safe<{ topics_detected: unknown }[]>(() => db.from('teaching_materials').select('topics_detected').eq('classroom_id', classroomId).eq('processing_status', 'completed')),
    safe<{ id: string; title: string | null }[]>(() => db.from('content_modules').select('id, title').eq('classroom_id', classroomId).neq('is_active', false).order('order_index', { ascending: true })),
    safe<{ kind: string; analysis: unknown }[]>(() => db.from('course_sources').select('kind, analysis').eq('classroom_id', classroomId).not('confirmed_at', 'is', null)),
  ]);

  const topics = uniq(
    (materials ?? []).flatMap((m) => (Array.isArray(m.topics_detected) ? m.topics_detected.filter((t): t is string => typeof t === 'string') : [])),
    40
  );
  const real = (modules ?? []).filter((m) => (m.title ?? '').trim()).map((m) => ({ id: m.id, title: (m.title as string).trim() }));

  let guideTopics: string[] = [];
  let examTopics: string[] = [];
  for (const s of sources ?? []) {
    if (s.kind === 'guide') {
      const a = parseAnalysis('guide', s.analysis);
      if (a && a.kind === 'guide') guideTopics = uniq(a.topics.map((t) => t.title), 150);
    } else if (s.kind === 'final_exam') {
      const a = parseAnalysis('final_exam', s.analysis);
      if (a && a.kind === 'final_exam') examTopics = uniq(a.items.map((i) => i.topic || i.statement), 40);
    }
  }
  return { topics, guideTopics, examTopics, modules: real };
}
