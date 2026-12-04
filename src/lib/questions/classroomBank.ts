// Preguntas repetidas ENTRE modulos de una misma clase. dropRepeated solo miraba el banco del propio modulo: en la prueba del 2026-12-03 una clase de 6 modulos quedo con la misma pregunta en casi
// todos. Tres piezas: leer lo que ya preguntan los otros modulos, decirselo a la IA y descartar las copias SIN dejar un modulo por debajo de una leccion (con poco material no hay para mas).

import { CLASSIC_TYPES } from '@/lib/aiLearning/evidenceGate';
import { dropRepeated, type Repeatable, type RepeatedResult } from '@/lib/questions/repeated';

/** Preguntas que ve el estudiante por leccion: por debajo de esto vale mas repetir que dejar el modulo sin leccion. */
export const MIN_PER_MODULE = 5;
const MAX_ASKED_IN_PROMPT = 40;
const MAX_ROWS = 1000;

export type SiblingQuestion = Repeatable & { review_status?: string | null };

/** Preguntas de los OTROS modulos de la clase. `db` ve los modulos; `bank` lee lesson_questions. Ante cualquier fallo devuelve [] (se genera como antes). */
export async function loadSiblingQuestions(db: any, bank: any, classroomId: string | null | undefined, moduleId: string): Promise<SiblingQuestion[]> {
  if (!classroomId) return [];
  try {
    const { data: modules, error } = await db.from('content_modules').select('id').eq('classroom_id', classroomId);
    const ids = (modules ?? []).map((m: { id: string }) => m.id).filter((id: string) => id !== moduleId);
    if (error || ids.length === 0) return [];
    const { data, error: bankError } = await bank
      .from('lesson_questions')
      .select('type, q, opts, ok, answers, keywords, pairs, evidence, review_status')
      .in('module_id', ids)
      .order('created_at', { ascending: false })
      .limit(MAX_ROWS);
    if (bankError) throw new Error(bankError.message);
    return data ?? [];
  } catch (e) {
    console.warn('[SIBLING_QUESTIONS]', { moduleId, error: e instanceof Error ? e.message : String(e) });
    return [];
  }
}

/** Bloque del prompt con lo que ya se pregunta en la clase ('' si no hay nada). Los minijuegos tienen enunciado generico y no se listan. */
export function askedElsewhereBlock(sibling: readonly SiblingQuestion[]): string {
  const asked = [...new Set(sibling.filter((q) => CLASSIC_TYPES.has(q.type ?? '') && q.type !== 'match').map((q) => (q.q ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean))].slice(0, MAX_ASKED_IN_PROMPT);
  if (asked.length === 0) return '';
  return `\n\nPREGUNTAS QUE YA HACEN OTROS MÓDULOS DE ESTA CLASE (no las repitas ni las reformules; pregunta por lo propio del tema de este módulo):\n${asked.map((q) => `- ${q}`).join('\n')}\n`;
}

/**
 * Quita las que repiten a otro modulo. Si con las que quedan (mas `alreadyServable`, las que el modulo ya puede servir) no se llega a MIN_PER_MODULE, devuelve las primeras copias necesarias.
 * `candidates` ya viene sin repetidas dentro del modulo. Conserva el orden original.
 */
export function dropRepeatedAcrossModules<T extends Repeatable>(
  candidates: readonly T[],
  sibling: readonly Repeatable[],
  alreadyServable = 0
): { kept: T[]; dropped: RepeatedResult<T>['dropped'] } {
  const { dropped } = dropRepeated(candidates, sibling);
  // Las repetidas «de la tanda» ya se miraron antes con las reglas del modulo: aqui solo cuentan las del banco de los otros.
  const fromSibling = dropped.filter((d) => d.against === 'banco');
  const missing = Math.max(0, MIN_PER_MODULE - alreadyServable - (candidates.length - fromSibling.length));
  const removed = fromSibling.slice(missing);
  const out = new Set(removed.map((d) => d.question));
  return { kept: candidates.filter((c) => !out.has(c)), dropped: removed };
}
