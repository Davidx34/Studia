// Memoria de CORRECCIONES recuperada por modulo (pedido del dueño, 2026-12-05: toda correccion debe volver al generador). Se recuperan las preguntas rechazadas de la clase y se ponen en el prompt con su
// motivo: primero las del mismo modulo, luego las que comparten tema, y dentro de eso las del profesor. NO se mezclan con material_chunks: el material es la fuente de verdad de lo que se pregunta (y lo ve el
// estudiante); una pregunta mala metida alli podria volver a salir como si fuera contenido del curso.
import { CATEGORIES, TEACHER_PREFIX, classifyReason } from './errorTaxonomy';

export const MAX_CORRECTIONS = 12;
export const CORRECTIONS_BUDGET = 1800;

export interface CorrectionRow {
  q: string | null;
  module_id: string;
  review_status: string | null;
  review_reason: string | null;
  reviewed_by: string | null;
}

const clean = (s: unknown, max: number): string => String(s ?? '').replace(/[\r\n\t]+/g, ' ').replace(/[`#<>]/g, '').replace(/\s{2,}/g, ' ').trim().slice(0, max);
const words = (s: string): Set<string> => new Set(s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]{5,}/g) ?? []);

/** Motivo que sirve para aprender. null = no es una correccion (sin veredicto firme o fallo de infraestructura). */
export function correctionReason(r: CorrectionRow): string | null {
  if (r.review_status !== 'rejected') return null;
  if (r.reviewed_by === 'teacher' && r.review_reason?.startsWith(TEACHER_PREFIX)) return `la rechazo el profesor (${clean(r.review_reason.slice(TEACHER_PREFIX.length), 160)})`;
  const infra = !r.review_reason?.trim() || CATEGORIES[classifyReason(r.review_reason)].origin === 'infraestructura';
  if (r.reviewed_by === 'teacher') return infra ? 'la rechazo el profesor' : `la rechazo el profesor (${clean(r.review_reason, 160)})`;
  return infra ? null : clean(r.review_reason, 200);
}

export function correctionsBlock(rows: CorrectionRow[], moduleId: string | undefined, moduleText: string): string {
  const topic = words(moduleText);
  const score = (r: CorrectionRow) => (r.module_id === moduleId ? 1000 : 0) + [...words(r.q ?? '')].filter((w) => topic.has(w)).length * 10 + (r.reviewed_by === 'teacher' ? 5 : 0);
  const seen = new Set<string>();
  const lines: string[] = [];
  let used = 0;
  for (const r of [...rows].sort((a, b) => score(b) - score(a))) {
    const reason = correctionReason(r);
    const q = clean(r.q, 180);
    if (!reason || q.length < 12 || seen.has(q.toLowerCase())) continue;
    const line = `- «${q}» → ${reason}`;
    if (used + line.length > CORRECTIONS_BUDGET || lines.length >= MAX_CORRECTIONS) break;
    seen.add(q.toLowerCase());
    lines.push(line);
    used += line.length;
  }
  return lines.length ? `CORRECCIONES ANTERIORES DE ESTA CLASE (preguntas rechazadas: no las repitas ni cometas el mismo error):\n${lines.join('\n')}` : '';
}

/** Nunca lanza: ante cualquier fallo devuelve '' y se genera como siempre. */
export async function loadCorrectionsBlock(db: { from: (t: string) => any } | null, classroomId: string, moduleId?: string): Promise<string> {
  if (!db) return '';
  try {
    const { data: mods } = await db.from('content_modules').select('id, title, description').eq('classroom_id', classroomId);
    const ids = (mods ?? []).map((m: { id: string }) => m.id);
    if (ids.length === 0) return '';
    const { data } = await db.from('lesson_questions').select('q, module_id, review_status, review_reason, reviewed_by').in('module_id', ids).eq('review_status', 'rejected').order('reviewed_at', { ascending: false }).limit(500);
    const mine = (mods ?? []).find((m: { id: string }) => m.id === moduleId);
    return correctionsBlock((data ?? []) as CorrectionRow[], moduleId, mine ? `${mine.title ?? ''} ${mine.description ?? ''}` : '');
  } catch {
    return '';
  }
}
