// Voces de IA (Gemini) que el profesor puede generar. Elegidas por el profesor el 2026-11-30 tras oir muestras.
export const AI_VOICES = [
  { id: 'Sulafat', label: 'Sulafat (cálida)' },
  { id: 'Achird', label: 'Achird (amigable)' },
  { id: 'Charon', label: 'Charon (informativa)' },
] as const;

export type AiVoiceId = (typeof AI_VOICES)[number]['id'];

export const isAiVoice = (v: unknown): v is AiVoiceId => AI_VOICES.some((x) => x.id === v);
export const voiceLabel = (id: string): string => AI_VOICES.find((x) => x.id === id)?.label ?? id;

export const AUDIO_BUCKET = 'material-audio';
export const audioPath = (classroomId: string, materialId: string, voice: string, index: number, hash: string): string =>
  `${classroomId}/${materialId}/${voice}/${index}-${hash.slice(0, 8)}.mp3`;

export interface AudioRow {
  voice: string;
  block_index: number;
  total_blocks: number;
  title: string;
  content: string;
  storage_path: string;
  seconds: number;
}

/** Solo las voces con TODAS sus partes: un audiolibro a medias no se ofrece al estudiante. */
export function completeVoices<T extends AudioRow>(rows: readonly T[]): Map<string, T[]> {
  const byVoice = new Map<string, T[]>();
  for (const r of rows) byVoice.set(r.voice, [...(byVoice.get(r.voice) ?? []), r]);
  const out = new Map<string, T[]>();
  for (const { id } of AI_VOICES) {
    const list = (byVoice.get(id) ?? []).slice().sort((a, b) => a.block_index - b.block_index);
    if (list.length > 0 && list.every((r, i) => r.block_index === i && r.total_blocks === list.length)) out.set(id, list);
  }
  return out;
}
