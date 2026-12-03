// Orden de la clase del profesor: cuatro etapas en el orden en que se trabaja un curso, mas el resumen y los ajustes de la IA aparte. Puro: la navegacion solo dibuja esto.

export type GroupId = 'resumen' | 'preparar' | 'planear' | 'revisar' | 'seguir' | 'ajustes';

export interface ClassSection {
  slug: string; // carpeta dentro de /teacher/classrooms/[id]
  label: string;
}

export interface ClassGroup {
  id: GroupId;
  label: string;
  step?: number; // numero de la etapa dentro del recorrido
  sections: ClassSection[];
}

export const CLASS_GROUPS: ClassGroup[] = [
  { id: 'resumen', label: 'Resumen', sections: [{ slug: 'resumen', label: 'Resumen' }] },
  {
    id: 'preparar',
    label: 'Preparar',
    step: 1,
    sections: [
      { slug: 'materials', label: 'Materiales' },
      { slug: 'media', label: 'Medios' },
      // Al final de la etapa: se prepara cuando los materiales ya estan cargados y procesados.
      { slug: 'study', label: 'Material de estudio' },
    ],
  },
  {
    id: 'planear',
    label: 'Planear',
    step: 2,
    sections: [
      { slug: 'partida', label: 'Punto de partida' },
      { slug: 'objectives', label: 'Objetivos' },
      { slug: 'plan', label: 'Plan del curso' },
      { slug: 'modules', label: 'Módulos' },
      { slug: 'lab', label: 'Laboratorio' },
    ],
  },
  { id: 'revisar', label: 'Revisar', step: 3, sections: [{ slug: 'review', label: 'Preguntas' }] },
  {
    id: 'seguir',
    label: 'Seguir',
    step: 4,
    sections: [
      { slug: 'progress', label: 'Progreso' },
      { slug: 'students', label: 'Estudiantes' },
    ],
  },
  {
    id: 'ajustes',
    label: 'Ajustes de IA',
    sections: [
      { slug: 'brain', label: 'Configurar IA' },
      { slug: 'playbook', label: 'Estilo de la IA' },
      { slug: 'doctrina', label: 'Doctrina' },
      { slug: 'research', label: 'Investigación' },
      { slug: 'global', label: 'Memoria global' },
      { slug: 'cycles', label: 'Ciclos' },
    ],
  },
];

export const classPath = (classroomId: string, slug: string): string => `/teacher/classrooms/${classroomId}/${slug}`;

/** Seccion abierta segun la ruta, comparando el segmento completo (no por prefijo). */
export function activeSlug(pathname: string, classroomId: string): string | null {
  const base = `/teacher/classrooms/${classroomId}/`;
  if (!pathname.startsWith(base)) return null;
  return pathname.slice(base.length).split('/')[0] || null;
}

export const groupOf = (slug: string | null): ClassGroup | null => CLASS_GROUPS.find((g) => g.sections.some((s) => s.slug === slug)) ?? null;
