// Punto de partida del curso: la guia de la asignatura (el camino) y el examen final (la meta).

export type SourceKind = 'guide' | 'final_exam';
export const SOURCE_KINDS: readonly SourceKind[] = ['guide', 'final_exam'];

// 'open' (desarrollo, ensayo, problema con procedimiento) y 'other' (graficas, mapas...) no se califican solos hoy.
export const ITEM_TYPES = ['multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'match', 'open', 'other'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];
export const AUTO_GRADABLE: readonly ItemType[] = ['multiple_choice', 'true_false', 'fill_blank', 'short_answer', 'match'];

export const ITEM_TYPE_LABEL: Record<ItemType, string> = {
  multiple_choice: 'Selección múltiple',
  true_false: 'Verdadero o falso',
  fill_blank: 'Completar',
  short_answer: 'Respuesta corta',
  match: 'Emparejar',
  open: 'Desarrollo o ensayo',
  other: 'Otro formato',
};

export interface GuideTopic {
  title: string;
  detail: string;
  quote: string;
}
export interface ExamItem {
  statement: string;
  type: ItemType;
  topic: string;
  answer: string | null; // solo si esta en el documento o la escribe el profesor; la IA no la adivina
  quote: string;
}

export type Analysis =
  | { kind: 'guide'; topics: GuideTopic[]; weeks: number | null; classesPerWeek: number | null; warnings: string[]; models?: string[] }
  | { kind: 'final_exam'; items: ExamItem[]; warnings: string[]; models?: string[] };

export const SOURCE_LIMITS = {
  minChars: 40,
  maxChars: 200_000,
  maxFileBytes: 4 * 1024 * 1024, // el cuerpo de una funcion de Vercel no admite mucho mas
  blockChars: 6000,
  maxBlocks: 36, // 36 x 6000 = 216 000: cabe todo el texto permitido (una guia de un año con los tres periodos)
  maxEntries: 300,
  title: 160,
  detail: 400,
  statement: 1500,
  answer: 600,
  quote: 300,
  weeks: 60,
  classesPerWeek: 14,
} as const;
