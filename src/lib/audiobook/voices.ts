// Que voz del navegador suena mejor. El nombre es la unica pista que da el navegador sobre la calidad. Puro.

export interface VoiceLike {
  voiceURI: string;
  name: string;
  lang: string;
  localService: boolean;
}

export type VoiceQuality = 'natural' | 'buena' | 'basica';

export function voiceQuality(v: VoiceLike): VoiceQuality {
  const name = v.name.toLowerCase();
  // Voces neuronales: las «Natural» de Edge, las «Premium»/«Mejorada» de Apple.
  if (/natural|neural|premium|enhanced|mejorada|siri/.test(name)) return 'natural';
  if (/google/.test(name)) return 'buena';
  return 'basica';
}

const QUALITY_SCORE: Record<VoiceQuality, number> = { natural: 300, buena: 200, basica: 100 };
// A igual calidad, primero el español de America (los estudiantes son de Colombia).
const REGION_SCORE: Record<string, number> = { 'es-co': 5, 'es-mx': 4, 'es-us': 3, 'es-419': 3 };

const score = (v: VoiceLike): number => {
  const name = v.name.toLowerCase();
  const poor = /compact|espeak/.test(name) ? -200 : 0;
  // Entre las basicas, la instalada (no envia el texto a ningun servicio).
  const local = voiceQuality(v) === 'basica' && v.localService ? 1 : 0;
  return QUALITY_SCORE[voiceQuality(v)] + (REGION_SCORE[v.lang.toLowerCase().replace('_', '-')] ?? 0) * 2 + local + poor;
};

/** Solo las voces en español, de la que mejor suena a la que peor. */
export function rankSpanishVoices<T extends VoiceLike>(voices: readonly T[]): T[] {
  return voices.filter((v) => v.lang.toLowerCase().startsWith('es')).sort((a, b) => score(b) - score(a) || a.name.localeCompare(b.name));
}
