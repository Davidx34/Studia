// De que trata ESTE modulo y de que tratan los otros. El generador solo recibia el titulo y el juez ni eso: en la revision del piloto (2026-12-05) 47 de 453 preguntas aprobadas eran de otro modulo,
// porque todos los modulos comparten los materiales de la clase. Los textos los escribe el profesor (o el plan que aprobo); se pasan por el mismo saneado que el material.

import { sanitizeLogged } from '@/lib/security/promptSanitizer';

const MAX_OTHERS = 40;
const MAX_DESCRIPTION = 600;
const MAX_KEYWORDS = 20;

export interface ModuleScope {
  title: string;
  description: string;
  keywords: string[];
  others: string[];
}

const oneLine = (v: unknown, max: number): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

/** Ante cualquier fallo devuelve null (se genera y se juzga como antes). */
export async function loadModuleScope(db: any, moduleId: string): Promise<ModuleScope | null> {
  try {
    const { data: own, error } = await db.from('content_modules').select('title, description, topic_keywords, classroom_id').eq('id', moduleId).single();
    if (error || !own?.title) return null;
    const { data: modules } = own.classroom_id
      ? await db.from('content_modules').select('id, title').eq('classroom_id', own.classroom_id).order('order_index')
      : { data: [] };
    return {
      title: oneLine(own.title, 200),
      description: oneLine(own.description, MAX_DESCRIPTION),
      keywords: (Array.isArray(own.topic_keywords) ? own.topic_keywords : []).map((k: unknown) => oneLine(k, 60)).filter(Boolean).slice(0, MAX_KEYWORDS),
      others: (modules ?? []).filter((m: any) => m.id !== moduleId).map((m: any) => oneLine(m.title, 200)).filter(Boolean).slice(0, MAX_OTHERS),
    };
  } catch (e) {
    console.warn('[MODULE_SCOPE]', { moduleId, error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

function describe(s: ModuleScope): string {
  return [
    `Título: ${s.title}`,
    s.description ? `Descripción: ${s.description}` : '',
    s.keywords.length ? `Palabras clave: ${s.keywords.join(', ')}` : '',
    s.others.length ? `OTROS MÓDULOS DE LA CLASE (sus temas NO son de este módulo):\n${s.others.map((t) => `- ${t}`).join('\n')}` : '',
  ].filter(Boolean).join('\n');
}

const clean = (s: ModuleScope): string => sanitizeLogged(describe(s), 'questions.scope');

/** Para el prompt del generador ('' sin datos). */
export function generatorScopeBlock(s: ModuleScope | null | undefined): string {
  if (!s) return '';
  return `ALCANCE DE ESTE MÓDULO (obligatorio):\n${clean(s)}\nEl material trae temas de varios módulos: pregunta SOLO por lo que pertenece a este módulo. Si no alcanza para la cantidad pedida, profundiza en este tema; no tomes el de otro.`;
}

/** Para el prompt del juez ('' sin datos). Una pregunta ajena no es incorrecta: va a revision del profesor, no se rechaza. */
export function judgeScopeBlock(s: ModuleScope | null | undefined): string {
  if (!s) return '';
  return `MÓDULO PARA EL QUE SON ESTAS PREGUNTAS:\n${clean(s)}\nCOMPROBACIÓN DE MÓDULO (se suma a los criterios de arriba y no los reemplaza): si el tema de la pregunta corresponde claramente a otro módulo de la lista y no al de este, no la apruebes: da "review" (o "fail" si además falla por otro criterio) y empieza el motivo con "Ajena al módulo:". Si es un repaso necesario para el tema de este módulo, o tienes duda, no la marques por esto.\n\n`;
}
