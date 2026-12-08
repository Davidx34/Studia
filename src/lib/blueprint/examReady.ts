// ¿Que evaluaciones del plan se pueden presentar HOY? Una evaluacion esta lista si con las preguntas APROBADAS se puede armar (la misma cuenta que al empezarla). Codigo puro.

import { startExam } from './examSession';
import type { BankRow } from './examBank';
import type { Blueprint } from './types';

export const FINAL_EXAM_ID = 'final';

// Ids de los cortes sin evaluacion lista, mas 'final' si la final tampoco se puede armar.
export function unreadyExams(plan: Blueprint, rows: readonly BankRow[]): Set<string> {
  const out = new Set<string>();
  for (const p of plan.periods) if (!startExam({ plan, rows, exam: { kind: 'period', periodId: p.id }, rng: () => 0 }).ok) out.add(p.id);
  if (!startExam({ plan, rows, exam: { kind: 'final' }, rng: () => 0 }).ok) out.add(FINAL_EXAM_ID);
  return out;
}

// Los nombres para mostrarle al profesor, en el orden del curso.
export function unreadyExamNames(plan: Blueprint, rows: readonly BankRow[]): string[] {
  const missing = unreadyExams(plan, rows);
  const names = plan.periods.slice().sort((a, b) => a.order - b.order).filter((p) => missing.has(p.id)).map((p) => p.name);
  return missing.has(FINAL_EXAM_ID) ? [...names, 'Evaluación final'] : names;
}

// Desde cuando se puede armar la evaluacion de un corte: la fecha de aprobacion de la pregunta que la completo. null si no se puede armar o falta alguna fecha.
function readyAt(plan: Blueprint, rows: readonly BankRow[], periodId: string): number | null {
  const approved = rows.filter((r) => r.review_status === 'approved');
  const dated = approved.map((r) => ({ r, at: Date.parse(r.reviewed_at ?? '') }));
  if (dated.some((d) => !Number.isFinite(d.at))) return null;
  dated.sort((a, b) => a.at - b.at);
  const works = (n: number) => startExam({ plan, rows: dated.slice(0, n).map((d) => d.r), exam: { kind: 'period', periodId }, rng: () => 0 }).ok;
  if (!works(dated.length)) return null;
  let lo = 1;
  let hi = dated.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (works(mid)) hi = mid;
    else lo = mid + 1;
  }
  return dated[lo - 1].at;
}

// Cortes cuya evaluacion quedo lista DESPUES de que el estudiante ya habia empezado un corte posterior (paso porque no existia): se presenta cuando quiera, sin volver a cerrarle nada.
// `startedAt` = fecha de la primera leccion terminada de cada modulo del plan.
export function passedExams(plan: Blueprint, rows: readonly BankRow[], startedAt: ReadonlyMap<string, string>): Set<string> {
  const out = new Set<string>();
  const periods = plan.periods.slice().sort((a, b) => a.order - b.order);
  periods.forEach((p, i) => {
    const later = periods.slice(i + 1).flatMap((x) => x.objectives.flatMap((o) => o.modules.map((m) => Date.parse(startedAt.get(m.id) ?? ''))));
    const first = Math.min(...later.filter(Number.isFinite));
    if (!Number.isFinite(first)) return;
    const ready = readyAt(plan, rows, p.id);
    if (ready !== null && first < ready) out.add(p.id);
  });
  return out;
}
