// El proceso de aprendizaje de una clase para el tablero del profesor: las mismas reglas del analisis de SOI, sobre lo que el tablero ya leyo.
// Aqui no hay notas de planilla, asi que no se cruza con ellas. Puro: sin red ni reloj propio.
import { leerEstudiante, reflexiones, resumirTemas, SEMANAS, type DatosProceso, type Lectura, type ResumenTema, type Tema } from '@/lib/academico/proceso';
import type { AttemptIn, ClassInput } from './attention';

const SEMANA = 7 * 86_400_000;
export const CORTE = 60;

export interface ProcesoClase {
  lecturas: Lectura[];
  temas: ResumenTema[];
  pensar: string[];
  /** Respuestas de las ultimas semanas, de la mas antigua a la actual. */
  actividad: number[];
  conDatos: number;
  inicial: number | null;
  dominio: number | null;
  atascados: number;
  pocos: number;
}

const media = (v: (number | null)[]) => {
  const l = v.filter((x): x is number => x !== null);
  return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null;
};

export function procesoDeClase(input: ClassInput, now: Date, nombres: ReadonlyMap<string, string> = new Map()): ProcesoClase {
  const modulos = new Map(input.modules.map((m) => [m.id, m.title]));
  const porEstudiante = new Map<string, AttemptIn[]>(input.students.map((s) => [s.id, []]));
  for (const a of input.attempts) if (modulos.has(a.module_id)) porEstudiante.get(a.student_id)?.push(a);

  const temas: DatosProceso['temas'] = {};
  const estudiantes: DatosProceso['estudiantes'] = input.students.map((s) => {
    const preguntas = new Map<string, AttemptIn[]>();
    const semanas = new Map<number, { n: number; dias: Set<string> }>();
    for (const a of porEstudiante.get(s.id) ?? []) {
      const g = preguntas.get(a.question_id);
      if (g) g.push(a);
      else preguntas.set(a.question_id, [a]);
      const semana = Math.max(0, Math.floor((now.getTime() - Date.parse(a.attempted_at)) / SEMANA));
      if (semana < SEMANAS) {
        const w = semanas.get(semana) ?? { n: 0, dias: new Set<string>() };
        w.n++;
        w.dias.add(a.attempted_at.slice(0, 10));
        semanas.set(semana, w);
      }
    }
    const suyos: Record<string, Tema> = {};
    for (const g of Array.from(preguntas.values())) {
      g.sort((x, y) => Date.parse(x.attempted_at) - Date.parse(y.attempted_at));
      const primero = g[0];
      const ultimo = g[g.length - 1];
      // Sin concepto, el tema es el modulo.
      const clave = primero.concept_tag || primero.module_id;
      temas[clave] ??= { nombre: nombres.get(clave) ?? (primero.concept_tag ? clave.replace(/_/g, ' ') : (modulos.get(primero.module_id) as string)), modulo: modulos.get(primero.module_id) ?? null };
      const t = (suyos[clave] ??= [0, 0, 0, 0]);
      t[0]++;
      if (primero.was_correct) t[1]++;
      if (ultimo.was_correct) t[2]++;
      else if (g.filter((x) => !x.was_correct).length >= 2) t[3]++;
    }
    return {
      id: s.id,
      nombre: s.name,
      vinculado: true,
      temas: suyos,
      semanas: Object.fromEntries(Array.from(semanas, ([k, w]) => [String(k), [w.n, w.dias.size] as [number, number]])),
      ultima: null,
    };
  });

  const lecturas = estudiantes.map((e) => leerEstudiante(e, null, CORTE)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
  const resumen = resumirTemas({ temas, estudiantes, preguntas: [] }, CORTE);
  const con = lecturas.filter((l) => l.dominio !== null);
  return {
    lecturas,
    temas: resumen,
    pensar: con.length ? reflexiones(lecturas, resumen) : [],
    actividad: Array.from({ length: SEMANAS }, (_, i) => lecturas.reduce((s, l) => s + l.actividad[i], 0)),
    conDatos: con.length,
    inicial: media(con.map((l) => l.inicial)),
    dominio: media(con.map((l) => l.dominio)),
    atascados: lecturas.filter((l) => l.perfil === 'se_atasca').length,
    pocos: lecturas.filter((l) => l.perfil === 'poco_constante' || l.perfil === 'sin_evidencia').length,
  };
}
