// En que va la clase: las cuatro etapas con sus cifras reales y el siguiente paso. Puro: la pagina solo cuenta filas y dibuja esto.
import type { GroupId } from './classNav';

export interface ClassCounts {
  materialsReady: number;
  materialsFailed: number;
  objectives: number;
  modules: number;
  modulesVisible: number; // los que el estudiante ve en su mapa
  questionsApproved: number;
  questionsPending: number; // esperan decision del profesor
  students: number;
  sourcesConfirmed?: number; // guia y examen final confirmados (0 a 2); sin dato no se pide
  modulesShort?: number; // modulos visibles sin las preguntas aprobadas necesarias para dominarlos
}

export interface StageSummary {
  id: GroupId;
  step: number;
  title: string;
  detail: string;
  done: boolean;
  warning?: string;
}

export interface NextStep {
  slug: string;
  action: string;
  reason: string;
}

const n = (count: number, one: string, many: string): string => `${count} ${count === 1 ? one : many}`;

export function stageSummaries(c: ClassCounts): StageSummary[] {
  const hidden = c.modules - c.modulesVisible;
  return [
    {
      id: 'preparar',
      step: 1,
      title: 'Preparar',
      detail: n(c.materialsReady, 'material listo', 'materiales listos'),
      done: c.materialsReady > 0,
      warning: c.materialsFailed ? n(c.materialsFailed, 'material no se pudo leer', 'materiales no se pudieron leer') : undefined,
    },
    {
      id: 'planear',
      step: 2,
      title: 'Planear',
      detail: `${n(c.objectives, 'objetivo', 'objetivos')} · ${n(c.modules, 'módulo', 'módulos')}`,
      done: c.modulesVisible > 0,
      warning: hidden > 0 ? `${n(hidden, 'módulo no aparece', 'módulos no aparecen')} en el mapa del estudiante` : undefined,
    },
    {
      id: 'revisar',
      step: 3,
      title: 'Revisar',
      detail: `${n(c.questionsApproved, 'pregunta aprobada', 'preguntas aprobadas')}`,
      done: c.questionsApproved > 0 && c.questionsPending === 0 && !c.modulesShort,
      warning:
        [
          c.questionsPending ? n(c.questionsPending, 'pregunta espera tu decisión', 'preguntas esperan tu decisión') : '',
          c.modulesShort ? `${n(c.modulesShort, 'módulo no tiene', 'módulos no tienen')} las 5 aprobadas que hacen falta para dominarlo` : '',
        ]
          .filter(Boolean)
          .join(' · ') || undefined,
    },
    {
      id: 'seguir',
      step: 4,
      title: 'Seguir',
      detail: n(c.students, 'estudiante inscrito', 'estudiantes inscritos'),
      done: c.students > 0,
    },
  ];
}

/** Lo primero que le falta a la clase, en el orden del recorrido. */
export function nextStep(c: ClassCounts): NextStep {
  // El curso se diseña desde el final; una clase que ya tiene modulos no se devuelve al principio.
  if (c.modules === 0 && c.sourcesConfirmed !== undefined && c.sourcesConfirmed < 2) {
    return { slug: 'partida', action: 'Entrega la guía y el examen final', reason: 'El curso se diseña desde el final: de esos dos documentos salen los objetivos y el orden de las clases.' };
  }
  if (c.materialsReady === 0) return { slug: 'materials', action: 'Sube tus materiales', reason: 'La IA crea los objetivos y las preguntas a partir de lo que subas.' };
  if (c.modules === 0) {
    return c.objectives === 0
      ? { slug: 'objectives', action: 'Define los objetivos de aprendizaje', reason: 'De cada objetivo salen los módulos que verán tus estudiantes.' }
      : { slug: 'objectives', action: 'Crea los módulos', reason: 'Ya tienes objetivos, pero todavía no hay módulos.' };
  }
  if (c.questionsPending > 0) return { slug: 'review', action: 'Revisa las preguntas pendientes', reason: 'Mientras no decidas, tus estudiantes no las ven.' };
  if (c.questionsApproved === 0) return { slug: 'objectives', action: 'Genera las preguntas de tus módulos', reason: 'Los módulos aún no tienen preguntas para practicar.' };
  if (c.students === 0) return { slug: 'students', action: 'Invita a tus estudiantes', reason: 'La clase ya tiene contenido para empezar.' };
  return { slug: 'progress', action: 'Mira el progreso de la clase', reason: 'Todo está preparado: ahora toca acompañar.' };
}
