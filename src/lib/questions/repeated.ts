// ¿La pregunta recien generada repite otra de la misma tanda o del banco del modulo? La compuerta de evidencia solo comparaba citas DENTRO de una llamada a la IA; cada generacion hace varias
// (activas y reserva, o una por apertura de modulo), asi que los pares casi identicos pasaban. Codigo puro, sin IA.
//
// Medido sobre el banco real (2026-11-28): comparar solo el enunciado se equivoca en las dos direcciones. «elasticidad INGRESO …» y «elasticidad PRECIO …» de la misma funcion se parecen 0,85 y
// preguntan cosas distintas (respuestas 1 y -1); dos preguntas sobre la TMS que son la misma se parecen 0,07 y las delata que comparten la cita y la respuesta. Por eso la respuesta manda:
//   - enunciado practicamente identico: repetida (aunque se tape otra palabra, una revela la otra);
//   - misma respuesta y enunciado parecido: repetida;
//   - misma respuesta y apoyada en la misma cita: repetida;
//   - respuesta distinta (o verdadero frente a falso): NO es repetida, salvo enunciado identico.
// Los minijuegos no se comparan: su enunciado es generico y el contenido vive en game_data.

import { jaccard } from '@/lib/blueprint/examSimilar';
import { comparable } from '@/lib/blueprint/examQuestion';
import { citasSolapadas, CLASSIC_TYPES } from '@/lib/aiLearning/evidenceGate';

export const REPEATED = { sameText: 0.95, similarText: 0.6, unknownAnswerText: 0.75, sameAnswer: 0.8, samePairs: 0.75 } as const;

export type RepeatReason = 'enunciado' | 'respuesta_y_enunciado' | 'respuesta_y_cita' | 'parejas';

/** Forma minima de una pregunta (sirve para lo generado y para una fila de lesson_questions). */
export interface Repeatable {
  type?: string | null;
  q?: string | null;
  opts?: unknown;
  ok?: unknown;
  answers?: unknown;
  keywords?: unknown;
  pairs?: unknown;
  evidence?: string | null;
}

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
const words = (s: string): Set<string> => new Set(comparable(s).split(' ').filter((w) => w.length >= 3 || /\d/.test(w)));

/** Respuesta correcta como texto. '' si no se puede saber. */
export function answerText(q: Repeatable): string {
  if (q.type === 'multiple_choice') {
    const i = Number(q.ok);
    const opt = q.ok !== null && q.ok !== undefined && Number.isInteger(i) ? strings(q.opts)[i] : undefined;
    return (opt ?? '').replace(/^\s*[A-Fa-f][.)]\s*/, '');
  }
  if (q.type === 'true_false') return q.ok === null || q.ok === undefined ? '' : String(q.ok) === 'true' ? 'verdadero' : 'falso';
  if (q.type === 'fill_blank') return strings(q.answers)[0] ?? '';
  if (q.type === 'short_answer') return strings(q.keywords).join(' ');
  return '';
}

/** Clave de una cifra o formula: sin espacios, llaves, signos de dolar ni punto final; conserva el menos y los operadores. */
const exactKey = (s: string): string => s.toLowerCase().replace(/−/g, '-').replace(/\\\$/g, '$').replace(/[\s{}$]/g, '').replace(/\.$/, '');

// jaccard() ignora las palabras de 1 y 2 letras y las cifras: sirve para «parecido», no para «identico». Aqui cuentan todas.
function identicalText(a: string, b: string): number {
  const x = new Set(comparable(a).split(' ').filter(Boolean));
  const y = new Set(comparable(b).split(' ').filter(Boolean));
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const w of x) if (y.has(w)) inter++;
  return inter / (x.size + y.size - inter);
}

// Dos ejercicios con cifras distintas («si el precio es 2» / «si es 5») son ejercicios distintos aunque el resto del texto coincida.
const numbersIn = (s: string): string => (s.replace(/−/g, '-').match(/-?\d+(?:[.,]\d+)?/g) ?? []).sort().join(' ');

// «Segun la Ley 115 de 1994» no es un dato del ejercicio: si SOLO una de las dos cita la norma, esas cifras no las distinguen. Si las dos citan, si cuentan (articulo 11 no es el 12).
const CITATION = /\b(?:ley|decreto|resoluci[oó]n|art[ií]culo|art\.)\s+\d+(?:\s+de\s+\d{4})?/gi;

function differentNumbers(a: string, b: string): boolean {
  const citesA = a.search(CITATION) >= 0;
  const citesB = b.search(CITATION) >= 0;
  const strip = citesA !== citesB;
  return numbersIn(strip ? a.replace(CITATION, ' ') : a) !== numbersIn(strip ? b.replace(CITATION, ' ') : b);
}

// «Aproximadamente 6 °C» y «6 °C» son la misma respuesta.
const APPROX = /^\s*(?:aproximadamente|aprox\.?|alrededor de|cerca de|unos|unas)\s+|\s+aproximadamente\s*(?=\.?\s*$)/gi;

/** true/false si se puede comparar; null si alguna respuesta no se conoce. «Esta explicada por la convexidad» y «convexidad» cuentan como la misma. */
export function sameAnswer(a: Repeatable, b: Repeatable): boolean | null {
  const x = answerText(a);
  const y = answerText(b);
  if (!comparable(x) || !comparable(y)) return null;
  // Respuestas con cifras o formulas: solo vale la igualdad exacta (comparable() borra el menos y haria iguales 1 y -1).
  if (/[\d=$]/.test(x + y)) return exactKey(x.replace(APPROX, '')) === exactKey(y.replace(APPROX, ''));
  if (comparable(x) === comparable(y)) return true;
  if (a.type === 'true_false' || b.type === 'true_false') return false;
  const wx = words(x);
  const wy = words(y);
  if (!wx.size || !wy.size) return false;
  const [small, big] = wx.size <= wy.size ? [wx, wy] : [wy, wx];
  let inside = 0;
  for (const w of small) if (big.has(w)) inside++;
  return inside / small.size >= REPEATED.sameAnswer;
}

const pairTerms = (q: Repeatable): Set<string> =>
  new Set((Array.isArray(q.pairs) ? q.pairs : []).map((p: any) => comparable(String(p?.term ?? p?.left ?? ''))).filter(Boolean));

/** Parte de los conceptos que comparten dos preguntas de emparejar (cada concepto cuenta entero, no palabra por palabra). */
function sharedTerms(a: Repeatable, b: Repeatable): number {
  const x = pairTerms(a);
  const y = pairTerms(b);
  if (!x.size || !y.size) return 0;
  let inter = 0;
  for (const t of x) if (y.has(t)) inter++;
  return inter / (x.size + y.size - inter);
}

/** Motivo por el que `candidate` repite a `other`, o null. */
export function repeatReason(candidate: Repeatable, other: Repeatable): RepeatReason | null {
  if (!CLASSIC_TYPES.has(candidate.type ?? '') || !CLASSIC_TYPES.has(other.type ?? '')) return null;
  // Emparejar: el enunciado es siempre el mismo («Empareja cada concepto…»); lo que importa son los conceptos.
  if (candidate.type === 'match' || other.type === 'match') {
    if (candidate.type !== other.type) return null;
    return sharedTerms(candidate, other) >= REPEATED.samePairs ? 'parejas' : null;
  }
  if (differentNumbers(candidate.q ?? '', other.q ?? '')) return null;
  const text = jaccard(candidate.q ?? '', other.q ?? '');
  const answer = sameAnswer(candidate, other);
  // Verdadero/falso con valores opuestos son preguntas distintas aunque el texto sea casi igual (una niega a la otra con una palabra).
  if (candidate.type === 'true_false' && other.type === 'true_false' && answer === false) return null;
  if (identicalText(candidate.q ?? '', other.q ?? '') >= REPEATED.sameText) return 'enunciado';
  if (answer === null) return text >= REPEATED.unknownAnswerText ? 'enunciado' : null;
  if (!answer) return null;
  if (text >= REPEATED.similarText) return 'respuesta_y_enunciado';
  // «verdadero» o «falso» no identifican un hecho: no bastan junto a la cita.
  if (candidate.type === 'true_false' || other.type === 'true_false') return null;
  if (candidate.evidence && other.evidence && citasSolapadas(candidate.evidence, other.evidence)) return 'respuesta_y_cita';
  return null;
}

export interface RepeatedResult<T> {
  kept: T[];
  dropped: { question: T; reason: RepeatReason; against: 'banco' | 'tanda' }[];
}

/** Conserva las preguntas que no repiten al banco ni a una anterior de la misma tanda (gana la primera). */
export function dropRepeated<T extends Repeatable>(candidates: readonly T[], bank: readonly Repeatable[]): RepeatedResult<T> {
  const kept: T[] = [];
  const dropped: RepeatedResult<T>['dropped'] = [];
  for (const q of candidates) {
    let hit: { reason: RepeatReason; against: 'banco' | 'tanda' } | null = null;
    for (const [list, against] of [[bank, 'banco'], [kept, 'tanda']] as const) {
      for (const o of list) {
        const reason = repeatReason(q, o);
        if (reason) {
          hit = { reason, against };
          break;
        }
      }
      if (hit) break;
    }
    if (hit) dropped.push({ question: q, ...hit });
    else kept.push(q);
  }
  return { kept, dropped };
}

/**
 * Filas del banco contra las que se compara: las que hoy se pueden servir y las rechazadas (no volver a generar lo que el profesor ya descarto). Las de un tipo que la clase dejo de permitir no
 * cuentan: no deben impedir una pregunta nueva de un tipo permitido.
 */
export function bankReferences<T extends Repeatable & { review_status?: string | null }>(rows: readonly T[], allowedTypes: ReadonlySet<string>): T[] {
  return rows.filter((r) => r.review_status === 'rejected' || allowedTypes.has(r.type ?? ''));
}

/** Resumen para el log (sin contenido de las preguntas). */
export const repeatedSummary = (dropped: RepeatedResult<unknown>['dropped']) =>
  dropped.reduce<Record<string, number>>((acc, d) => {
    const key = `${d.against}:${d.reason}`;
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, {});
