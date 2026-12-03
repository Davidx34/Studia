// La IA mientras un profesor CREA una clase: aqui importa mas la calidad que la prisa. Se le da tiempo al modelo preferido, se reintenta antes de bajar a uno de
// respaldo y se anota QUIEN escribio cada cosa. El tiempo se reparte contra un plazo para no pasar del tope de la ruta.

import { describeAttempts, routeText } from '@/lib/ai/gateway/router';
import type { Candidate } from '@/lib/ai/gateway/types';
import { studyChain } from '@/lib/study/generate';

export const CREATION_TIMEOUT_MS = 90_000;
const MIN_TIMEOUT_MS = 15_000;

export interface Served {
  provider: string;
  model: string;
  fallback: boolean; // respondio uno distinto del preferido
}

// Cuanto esperar y cuantas veces al preferido, segun lo que queda del plazo: si no caben dos intentos largos y un respaldo, se intenta una vez.
export function budgetFor(remainingMs: number): { timeoutMs: number; tries: number } {
  const timeoutMs = Math.min(CREATION_TIMEOUT_MS, Math.max(MIN_TIMEOUT_MS, Math.floor(remainingMs / 2)));
  return { timeoutMs, tries: remainingMs >= 2 * timeoutMs + 30_000 ? 2 : 1 };
}

export interface CreationCaller {
  call: (prompt: string) => Promise<string | null>;
  served: Served[];
  providers: () => string[];
}

export function creationCaller(opts: { deadlineMs: number; chain?: () => Candidate[]; route?: typeof routeText; now?: () => number }): CreationCaller {
  const now = opts.now ?? Date.now;
  const route = opts.route ?? routeText;
  const end = now() + opts.deadlineMs;
  const served: Served[] = [];
  return {
    served,
    providers: () => Array.from(new Set(served.map((s) => s.provider))),
    call: async (prompt) => {
      const chain = (opts.chain ?? studyChain)();
      if (chain.length === 0) return null;
      const first = chain[0];
      const { timeoutMs, tries } = budgetFor(end - now());
      const r = await route<string>({
        task: 'study',
        prompt,
        maxTokens: 4096,
        temperature: 0.3,
        chain,
        timeoutMs,
        maxAttempts: 3,
        attemptsPerCandidate: (c) => (c.provider === first.provider && c.model === first.model ? tries : 1),
        validate: (text) => (text.trim() ? { value: text, quality: 1 } : null),
      });
      if (!r.ok) {
        console.warn(`[creacion] sin proveedor utilizable (${r.reason}): ${describeAttempts(r.attempts)}`);
        return null;
      }
      const fallback = r.provider !== first.provider || r.model !== first.model;
      if (fallback) console.log(`[LLM_FALLBACK] creacion servida por ${r.provider}/${r.model} en lugar de ${first.provider}/${first.model}`);
      served.push({ provider: r.provider, model: r.model, fallback });
      return r.value;
    },
  };
}

// "gemini-3.5-flash" o "c4ai-aya-expanse-32b (respaldo)", sin repetir.
export function modelLabels(served: readonly Served[]): string[] {
  return Array.from(new Set(served.map((s) => `${s.model}${s.fallback ? ' (respaldo)' : ''}`)));
}

export type GenerationTask = 'course_source' | 'exam_questions' | 'lesson_questions';

// Registro de quien escribio que (migracion 130). Nunca estorba: si falla, se anota en el log y se sigue.
export async function logGeneration(db: any, ctx: { task: GenerationTask; classroomId?: string | null; moduleId?: string | null }, served: readonly Served[]): Promise<void> {
  if (!db || served.length === 0) return;
  try {
    const rows = served.slice(0, 100).map((s) => ({ task: ctx.task, classroom_id: ctx.classroomId ?? null, module_id: ctx.moduleId ?? null, provider: s.provider, model: s.model, fallback: s.fallback }));
    const { error } = await db.from('ai_generation_log').insert(rows);
    if (error) console.warn('[AI_GENERATION_LOG]', String(error.message ?? '').slice(0, 120));
  } catch (e) {
    console.warn('[AI_GENERATION_LOG]', e instanceof Error ? e.message.slice(0, 120) : 'desconocido');
  }
}
