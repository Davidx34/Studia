// Aporte de UNA clase a la memoria global (migracion 133): solo nombres de conceptos y conteos de tipos de error. Nada de textos, definiciones ni personas. Los resultados de los
// estudiantes no se copian: la vista global_memory_results los agrega en la base. Un nombre solo aparece en las vistas globales cuando lo comparten al menos 2 profesores.
import { classifyReason, isFormValidatorReason } from '@/lib/aiLearning/errorTaxonomy';
import { readGraph } from './graphRead';
import type { ConceptKind, Graph } from './types';

const PRIVATE_KINDS: readonly ConceptKind[] = ['persona', 'ejemplo'];
const MAX_NAME_WORDS = 8;

export function sharedConcepts(graph: Graph): { key: string; name: string }[] {
  return graph.concepts.filter((c) => !PRIVATE_KINDS.includes(c.kind) && c.name.split(/\s+/).length <= MAX_NAME_WORDS && !/[@\d]{5,}|@/.test(c.name)).map((c) => ({ key: c.key, name: c.name }));
}

export function errorCounts(reasons: (string | null)[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const r of reasons) {
    if (isFormValidatorReason(r)) continue;
    const cat = classifyReason(r);
    out[cat] = (out[cat] ?? 0) + 1;
  }
  return out;
}

/** Nunca lanza: un fallo aqui no debe impedir que la clase quede con su memoria. */
export async function contributeToGlobal(admin: any, classroomId: string): Promise<void> {
  try {
    const { data: memory } = await admin.from('class_memory').select('graph').eq('classroom_id', classroomId).maybeSingle();
    const { data: modules } = await admin.from('content_modules').select('id').eq('classroom_id', classroomId);
    const ids = (modules ?? []).map((m: { id: string }) => m.id);
    const { data: rejected } = ids.length ? await admin.from('lesson_questions').select('review_reason').in('module_id', ids).in('review_status', ['rejected', 'human_review']).limit(5000) : { data: [] };
    const { error } = await admin.from('global_memory_contributions').upsert(
      {
        classroom_id: classroomId,
        concepts: sharedConcepts(readGraph(memory?.graph)),
        errors: errorCounts((rejected ?? []).map((r: { review_reason: string | null }) => r.review_reason)),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'classroom_id' }
    );
    if (error) console.warn('[GLOBAL_MEMORY]', { classroomId, error: error.message });
  } catch (e) {
    console.warn('[GLOBAL_MEMORY]', { classroomId, error: e instanceof Error ? e.message : String(e) });
  }
}
