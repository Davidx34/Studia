// Validar un analisis (venga de la IA o de lo que el profesor edito en la pantalla). Codigo puro, sin red.

import { ITEM_TYPES, SOURCE_LIMITS as L, type Analysis, type ExamItem, type GuideTopic, type ItemType, type SourceKind } from './types';

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);

export const clean = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export const intIn = (v: unknown, max: number): number | null => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v;
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= max ? n : null;
};

export function toTopic(v: unknown): GuideTopic | null {
  if (!isObj(v)) return null;
  const title = clean(v.title, L.title);
  return title ? { title, detail: clean(v.detail, L.detail), quote: clean(v.quote, L.quote) } : null;
}

export function toItem(v: unknown): ExamItem | null {
  if (!isObj(v)) return null;
  const statement = clean(v.statement, L.statement);
  if (!statement) return null;
  const type = (ITEM_TYPES as readonly string[]).includes(v.type as string) ? (v.type as ItemType) : 'other';
  return { statement, type, topic: clean(v.topic, L.title), answer: clean(v.answer, L.answer) || null, quote: clean(v.quote, L.quote) };
}

const list = <T>(v: unknown, f: (x: unknown) => T | null): T[] => (Array.isArray(v) ? v.map(f).filter((x): x is T => x !== null).slice(0, L.maxEntries) : []);

// Lo que se guarda y lo que confirma el profesor: al menos un tema o una pregunta.
export function parseAnalysis(kind: SourceKind, v: unknown): Analysis | null {
  if (!isObj(v)) return null;
  const warnings = list(v.warnings, (w) => clean(w, 300) || null).slice(0, 20);
  const models = list(v.models, (m) => clean(m, 120) || null).slice(0, 10);
  if (kind === 'guide') {
    const topics = list(v.topics, toTopic);
    return topics.length ? { kind, topics, weeks: intIn(v.weeks, L.weeks), classesPerWeek: intIn(v.classesPerWeek, L.classesPerWeek), warnings, models } : null;
  }
  const items = list(v.items, toItem);
  return items.length ? { kind, items, warnings, models } : null;
}
