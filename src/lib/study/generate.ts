// Generacion de fichas de lectura y flashcards a partir del Markdown del material.
// El orquestador recibe la funcion que llama al modelo para poder probarlo sin red. Que modelo va primero esta al final del archivo.

import { routeText, describeAttempts, hasProviderFor, chainWithCohere, type Candidate } from '@/lib/ai/gateway';
import { sanitizeLogged } from '@/lib/security/promptSanitizer';
import type { ChunkGroup } from './grouping';
import { extractJsonObject, validateGroupCards, type FichaCard, type FlashCard } from './validate';

export type ModelCaller = (prompt: string) => Promise<string | null>;

export function buildStudyPrompt(group: ChunkGroup, materialName: string): string {
  return `Eres un tutor que prepara material de estudio para estudiantes a partir de UN fragmento de sus apuntes.
Material: "${sanitizeLogged(materialName, 'study.generate:nombre', { maxChars: 120 })}"${group.section ? `\nSeccion: "${sanitizeLogged(group.section, 'study.generate:seccion', { maxChars: 160 })}"` : ''}

REGLAS
- Usa SOLO informacion que este en el fragmento. No agregues datos, definiciones ni ejemplos de tu propio conocimiento.
- Escribe en espanol claro, con las mismas palabras tecnicas del fragmento.
- Cada pregunta de las flashcards debe entenderse sola (sin "segun el texto" ni "en el fragmento").
- Respuestas de flashcard breves: una o dos oraciones.
- Si el fragmento tiene formulas, conservalas en LaTeX entre $...$ y escribe cada barra invertida DOBLE dentro del JSON (\\\\frac).
- Entre 5 y 8 flashcards que cubran ideas distintas. Sin preguntas repetidas.

Responde SOLO con un JSON valido, sin explicacion, con esta forma exacta:
{"ficha":{"titulo":"...","idea_principal":"...","puntos_clave":["...","..."],"terminos":[{"termino":"...","definicion":"..."}],"pregunta_reflexion":"..."},"flashcards":[{"pregunta":"...","respuesta":"..."}]}

FRAGMENTO
${sanitizeLogged(group.text, 'study.generate')}`;
}

export interface GeneratedCards {
  fichas: (FichaCard & { section: string | null })[];
  flashcards: (FlashCard & { section: string | null })[];
  groupsOk: number;
  groupsFailed: number;
  // Por que fallaron los bloques que fallaron (para decirselo al profesor con claridad):
  //  - noResponse: el modelo no contesto (limite de uso, conexion, sin llave)
  //  - rejected:   contesto, pero nada paso la verificacion contra el material (formato roto o contenido ajeno)
  //  - skipped:    no se alcanzo a procesar por el limite de tiempo
  noResponse: number;
  rejected: number;
  skipped: number;
}

export type GroupOutcome = { cards: NonNullable<ReturnType<typeof validateGroupCards>> } | { reason: 'noResponse' | 'rejected' };

// Hasta 2 intentos por bloque: un JSON mal formado o un bloque sin tarjetas validas suele resolverse al reintentar.
const ATTEMPTS = 2;

async function generateForGroup(group: ChunkGroup, materialName: string, call: ModelCaller): Promise<GroupOutcome> {
  let answered = false;
  for (let i = 0; i < ATTEMPTS; i++) {
    const text = await call(buildStudyPrompt(group, materialName));
    if (!text) continue;
    answered = true;
    const parsed = extractJsonObject(text);
    if (!parsed) continue;
    const cards = validateGroupCards(parsed, group.text);
    if (cards.ficha || cards.flashcards.length > 0) return { cards };
  }
  return { reason: answered ? 'rejected' : 'noResponse' };
}

export async function generateStudyCards(
  groups: ChunkGroup[],
  materialName: string,
  call: ModelCaller,
  concurrency = 2,
  deadline: number = Infinity
): Promise<GeneratedCards> {
  const results: ({ group: ChunkGroup; outcome: GroupOutcome | 'skipped' } | null)[] = new Array(groups.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (true) {
      const idx = next++;
      if (idx >= groups.length) return;
      // La funcion tiene un tope de tiempo: mejor guardar lo logrado que perderlo todo al cortarse.
      if (Date.now() > deadline) {
        results[idx] = { group: groups[idx], outcome: 'skipped' };
        continue;
      }
      results[idx] = { group: groups[idx], outcome: await generateForGroup(groups[idx], materialName, call) };
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, groups.length) }, worker));

  const out: GeneratedCards = { fichas: [], flashcards: [], groupsOk: 0, groupsFailed: 0, noResponse: 0, rejected: 0, skipped: 0 };
  for (const r of results) {
    if (!r) continue;
    if (r.outcome === 'skipped') {
      out.groupsFailed++;
      out.skipped++;
    } else if ('reason' in r.outcome) {
      out.groupsFailed++;
      out[r.outcome.reason]++;
    } else {
      out.groupsOk++;
      const section = r.group.section;
      if (r.outcome.cards.ficha) out.fichas.push({ ...r.outcome.cards.ficha, section });
      for (const f of r.outcome.cards.flashcards) out.flashcards.push({ ...f, section });
    }
  }
  return out;
}

// ── Llamada real al modelo ──
// Dos caminos, elegidos por medicion (2026-11-30, docs/IA_MODELOS_Y_PRESUPUESTO.md):
//   - callStudyModel (memoria de la clase, plan por cortes, preguntas de examen y fichas): Gemini 3.5 Flash primero y, si no responde, Cohere y el resto de la pasarela.
//   - callLabModel (diseño de laboratorios): Cohere primero y SIN Gemini, que daba por insuficiente un material que si alcanzaba.
// Si el entorno fija AI_CHAIN_STUDY manda el entorno; sin llave de Gemini todo queda como antes.
export const STUDY_QUALITY_MODEL = 'gemini-3.5-flash';

export function studyChain(env: Record<string, string | undefined> = process.env): Candidate[] {
  const base = chainWithCohere('study', 'first', env);
  if (env.AI_CHAIN_STUDY?.trim() || !env.GEMINI_API_KEY) return base;
  const head: Candidate = { provider: 'gemini', model: env.STUDY_MODEL?.trim() || STUDY_QUALITY_MODEL };
  return [head, ...base.filter((c) => !(c.provider === head.provider && c.model === head.model))];
}

export function labChain(env: Record<string, string | undefined> = process.env): Candidate[] {
  const base = chainWithCohere('study', 'first', env);
  if (env.AI_CHAIN_STUDY?.trim()) return base;
  const others = base.filter((c) => c.provider !== 'gemini');
  return others.length > 0 ? others : base;
}

export function hasStudyProvider(): boolean {
  return !!process.env.COHERE_API_KEY || !!process.env.GEMINI_API_KEY || hasProviderFor('study');
}

function caller(chainOf: () => Candidate[], limits: { timeoutMs?: number; maxAttempts?: number } = {}): ModelCaller {
  return async (prompt) => {
    const chain = chainOf();
    if (chain.length === 0) return null;
    const r = await routeText<string>({
      task: 'study',
      prompt,
      maxTokens: 4096,
      temperature: 0.3,
      chain,
      ...limits,
      validate: (text) => (text.trim() ? { value: text, quality: 1 } : null),
    });
    if (!r.ok) {
      console.warn(`[study] sin proveedor utilizable (${r.reason}): ${describeAttempts(r.attempts)}`);
      return null;
    }
    if (r.provider !== chain[0].provider) console.log(`[LLM_FALLBACK] estudio servido por ${r.provider}/${r.model} en lugar de ${chain[0].provider}`);
    return r.value;
  };
}

export const callStudyModel: ModelCaller = caller(studyChain);
export const callLabModel: ModelCaller = caller(labChain);
// Respuestas que el profesor espera mirando la pantalla: cada modelo tiene 25 s y como mucho se prueban dos, para no pasar del tope de la ruta.
export const INTERACTIVE_TIMEOUT_MS = 25_000;
export const callInteractiveModel: ModelCaller = caller(studyChain, { timeoutMs: INTERACTIVE_TIMEOUT_MS, maxAttempts: 2 });
