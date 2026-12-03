// La clave al final de un examen ("Clave: 1-b, 3-cuneiforme") la lee el CODIGO: el modelo no la aplica con fiabilidad. Y arregla dos errores que comete al partir preguntas:
// separar las opciones como si fueran otra pregunta y tomar la clave por una pregunta. Codigo puro.

import { comparable } from '@/lib/blueprint/examQuestion';
import { SOURCE_LIMITS as L, type ExamItem, type GuideTopic } from './types';

const HEADING = /^[ \t]*(clave( de respuestas)?|respuestas( correctas)?|soluciones|solucionario)[ \t]*(:|$)/gim;
const PAIR = /(?:^|[\s,;|])(\d{1,3})[ \t]*[-.):=][ \t]*([^,;\n|]{1,80}?)(?=[ \t]*(?:[,;\n|]|$)|[ \t]+\d{1,3}[ \t]*[-.):=])/g;
const ORPHAN_OPTIONS = /^\s*\(?a\s*[).]\s/i;
const KEY_ITEM = /^\s*(clave|respuestas|soluciones|solucionario)\b[^?]*:/i;

export function parseAnswerKey(text: string): Map<number, string> {
  const out = new Map<number, string>();
  const heads = [...text.matchAll(HEADING)];
  const last = heads[heads.length - 1];
  if (!last) return out;
  for (const m of text.slice(last.index! + last[0].length).matchAll(PAIR)) {
    const value = m[2].trim().replace(/\.$/, '');
    // Una "respuesta" con signo de pregunta es en realidad otra pregunta: no era una clave.
    if (/[?¿]/.test(value)) return new Map();
    if (value) out.set(Number(m[1]), value);
  }
  return out;
}

// El texto de la opcion que la clave senala por su letra.
function optionText(statement: string, letter: string): string | null {
  const m = statement.match(new RegExp(`(?:^|\\s)\\(?${letter}\\s*[).]\\s*(.+?)(?=\\s+\\(?[a-h]\\s*[).]\\s|$)`, 'i'));
  return m ? m[1].trim() : null;
}

const plain = (s: string): string => comparable(s.replace(/^\s*\d{1,3}\s*[.)-]/, ''));

// El numero de la pregunta: el modelo suele quitarlo, asi que se busca en el documento la linea numerada con la que empieza.
export function numberOf(statement: string, text: string): number | null {
  const own = statement.match(/^\s*(\d{1,3})\s*[.)-]/);
  if (own) return Number(own[1]);
  const wanted = plain(statement);
  for (const line of text.split('\n')) {
    const m = line.match(/^\s*(\d{1,3})\s*[.)-]\s*(.+)$/);
    const body = m ? comparable(m[2]) : '';
    if (m && body.length >= 8 && (wanted.startsWith(body) || body.startsWith(wanted))) return Number(m[1]);
  }
  return null;
}

// Las viñetas que cuelgan de una "Unidad/Tema/..." son subtemas: el modelo las pierde a veces. Las viñetas bajo otro encabezado (normas, evaluacion) no se tocan.
export function bulletsUnderUnits(text: string): GuideTopic[] {
  const out: GuideTopic[] = [];
  let inUnit = false;
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    const bullet = line.match(/^\s*[-•*–]\s+(.{3,160})$/);
    if (/^[\s#*]*(unidad|tema|m[oó]dulo|cap[ií]tulo|bloque|eje)\b/i.test(line)) inUnit = true;
    else if (!bullet) inUnit = false;
    else if (inUnit) out.push({ title: bullet[1].trim(), detail: '', quote: bullet[1].trim().slice(0, L.quote) });
  }
  return out;
}

// Junta lo que dio el modelo con las viñetas que se le escaparon, en el orden del documento.
export function tidyTopics(topics: GuideTopic[], text: string): GuideTopic[] {
  const seen = topics.map((t) => comparable(t.title));
  const missing = bulletsUnderUnits(text).filter((b) => !seen.some((s) => s.includes(comparable(b.title))));
  if (missing.length === 0) return topics;
  const hay = comparable(text);
  const at = (t: GuideTopic) => {
    const i = hay.indexOf(comparable(t.title));
    return i >= 0 ? i : hay.indexOf(comparable(t.quote));
  };
  return [...topics, ...missing].sort((a, b) => at(a) - at(b));
}

export function tidyItems(items: ExamItem[], text: string): ExamItem[] {
  const merged: ExamItem[] = [];
  for (const it of items) {
    if (KEY_ITEM.test(it.statement)) continue;
    const prev = merged[merged.length - 1];
    if (prev && ORPHAN_OPTIONS.test(it.statement)) merged[merged.length - 1] = { ...prev, statement: `${prev.statement} ${it.statement}`.slice(0, L.statement), type: 'multiple_choice', answer: prev.answer ?? it.answer };
    else merged.push(it);
  }
  const key = parseAnswerKey(text);
  return merged.map((it) => {
    const n = numberOf(it.statement, text);
    const value = n === null ? undefined : key.get(n);
    if (it.answer || !value) return it;
    const answer = /^[a-h]$/i.test(value) ? (optionText(it.statement, value) ?? `Opción ${value.toLowerCase()}`) : value;
    return { ...it, answer: answer.slice(0, L.answer) };
  });
}
