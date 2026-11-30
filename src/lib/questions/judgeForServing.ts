// Al estudiante solo le llegan preguntas APROBADAS. Las que nadie ha revisado (recien generadas o atrasadas) pasan por el juez en el momento.
// El juez nunca aprueba por omision: sin veredicto la pregunta se queda «pending» y no se muestra (se intentara otra vez). Sin red propia: juzgar y guardar llegan de fuera.
import { guardVerdict, guardedReason } from '@/lib/aiLearning/judgeGuard';
import type { Calibration } from '@/lib/aiLearning/judgeCalibration';

// Tope por apertura: el estudiante esta esperando y la cuota del juez es limitada.
export const JUDGE_PER_OPEN = 10;

export const AWAITING_REVIEW_MESSAGE = 'Las preguntas de esta lección todavía están en revisión. Avísale a tu profesor y vuelve más tarde.';

interface Verdict {
  verdict: 'pass' | 'fail' | 'review';
  reason: string;
}

export interface JudgeDeps {
  judge: (rows: any[]) => Promise<Map<string, Verdict | null>>;
  calibration?: Pick<Calibration, 'status'> | null;
  /** Guarda el veredicto. false = no se guardo: la pregunta sigue como estaba. */
  save: (id: string, patch: Record<string, unknown>) => Promise<boolean>;
  now?: () => Date;
}

export function verdictPatch(result: Verdict, calibration: JudgeDeps['calibration'], at: string): Record<string, unknown> {
  const base = { reviewed_by: 'ai_judge', reviewed_at: at, review_reason: result.reason };
  if (result.verdict === 'fail') return { ...base, review_status: 'rejected', is_backup: true };
  if (result.verdict === 'review') return { ...base, review_status: 'human_review' };
  // Si el juez no coincide lo suficiente con el profesor, lo que aprueba lo confirma el profesor.
  return guardVerdict('pass', calibration).guarded ? { ...base, review_status: 'human_review', review_reason: guardedReason(result.reason) } : { ...base, review_status: 'approved' };
}

/** Juzga las «pending» (hasta JUDGE_PER_OPEN) y devuelve las filas con lo que quedo guardado. Nunca lanza. */
export async function judgeForServing<T extends { id: string; review_status?: string | null }>(rows: T[], deps: JudgeDeps): Promise<T[]> {
  const pending = rows.filter((r) => r.review_status === 'pending').slice(0, JUDGE_PER_OPEN);
  if (pending.length === 0) return rows;
  try {
    const verdicts = await deps.judge(pending);
    const at = (deps.now?.() ?? new Date()).toISOString();
    const changed = new Map<string, Record<string, unknown>>();
    await Promise.all(
      pending.map(async (row) => {
        const result = verdicts.get(row.id);
        if (!result) return;
        const patch = verdictPatch(result, deps.calibration, at);
        if (await deps.save(row.id, patch)) changed.set(row.id, patch);
      }),
    );
    return rows.map((r) => (changed.has(r.id) ? { ...r, ...changed.get(r.id) } : r));
  } catch (e) {
    console.warn('[JUDGE_FOR_SERVING]', e instanceof Error ? e.message : e);
    return rows;
  }
}
