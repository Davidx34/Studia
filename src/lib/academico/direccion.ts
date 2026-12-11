// El proceso de aprendizaje visto desde rectoria y coordinacion (migracion 141). Mismas reglas que ve el docente, agregadas.
// No hay datos de docentes: se agrupa por grado, area y estudiante.
import { createClient } from '@/lib/supabase/client';
import { leerEstudiante, type Lectura } from './proceso';

export interface DatosDireccion {
  cursos: { grado: number; letra: string; asignatura: string; area: string; vinculada: boolean }[];
  estudiantes: string[];
  /** [curso, estudiante, preguntas, al primer intento, al ultimo, repetidas, dias, nota] */
  filas: [number, number, number, number, number, number, number, number | null][];
  temas: { grado: number; asignatura: string; area: string; nombre: string; estudiantes: number; inicial: number; dominio: number; bajo: number }[];
  semanas: Record<string, [number, number]>;
}

export interface Fila extends Lectura {
  estudiante: number;
  grado: number;
  letra: string;
  asignatura: string;
  area: string;
}

export function leerFilas(d: DatosDireccion, corte: number): Fila[] {
  return d.filas.map(([c, e, n, primero, ultimo, repetidos, dias, nota]) => {
    const curso = d.cursos[c];
    const l = leerEstudiante(
      { id: `${c}.${e}`, nombre: d.estudiantes[e], vinculado: true, temas: n ? { t: [n, primero, ultimo, repetidos] } : {}, semanas: { '0': [0, dias] }, ultima: null },
      nota,
      corte,
    );
    return { ...l, estudiante: e, grado: curso.grado, letra: curso.letra, asignatura: curso.asignatura, area: curso.area };
  });
}

const media = (v: (number | null)[]) => {
  const l = v.filter((x): x is number => x !== null);
  return l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null;
};
const pct = (a: number, b: number) => (b ? Math.round((100 * a) / b) : 0);

export interface Resumen {
  filas: number;
  con: number;
  participacion: number;
  inicial: number | null;
  dominio: number | null;
  /** Filas con nota y practica suficiente: de ellas salen los porcentajes de cruce. */
  cruzadas: number;
  inflada: number;
  oculta: number;
}

export function resumir(filas: readonly Fila[]): Resumen {
  const con = filas.filter((f) => f.dominio !== null);
  const cruzadas = filas.filter((f) => f.cruce !== 'sin_evidencia');
  return {
    filas: filas.length,
    con: con.length,
    participacion: pct(con.length, filas.length),
    inicial: media(con.map((f) => f.inicial)),
    dominio: media(con.map((f) => f.dominio)),
    cruzadas: cruzadas.length,
    inflada: pct(cruzadas.filter((f) => f.cruce === 'nota_sin_dominio').length, cruzadas.length),
    oculta: pct(cruzadas.filter((f) => f.cruce === 'dominio_sin_nota').length, cruzadas.length),
  };
}

export function agrupar<K extends string | number>(filas: readonly Fila[], clave: (f: Fila) => K): [K, Fila[]][] {
  const m = new Map<K, Fila[]>();
  for (const f of filas) {
    const k = clave(f);
    const g = m.get(k);
    if (g) g.push(f);
    else m.set(k, [f]);
  }
  return Array.from(m.entries());
}

export interface Acompanar {
  nombre: string;
  curso: string;
  materias: string[];
}

/** Estudiantes con dificultad en dos o mas asignaturas a la vez: lo que un solo docente no alcanza a ver. */
export function acompanar(filas: readonly Fila[]): Acompanar[] {
  return agrupar(filas.filter((f) => f.cruce === 'ambos_bajos' || f.perfil === 'se_atasca'), (f) => f.estudiante)
    .filter(([, g]) => g.length >= 2)
    .map(([, g]) => ({ nombre: g[0].nombre, curso: `${g[0].grado === 0 ? 'Transición' : `${g[0].grado}.º`} ${g[0].letra}`, materias: g.map((f) => f.asignatura).sort((a, b) => a.localeCompare(b, 'es')) }))
    .sort((a, b) => b.materias.length - a.materias.length || a.nombre.localeCompare(b.nombre, 'es'));
}

export interface Decision {
  titulo: string;
  evidencia: string;
  hacer: string;
}

/** Que decidir desde la direccion, en orden. */
export function decisiones(filas: readonly Fila[], temas: DatosDireccion['temas']): Decision[] {
  const r: Decision[] = [];
  const total = resumir(filas);
  if (!total.filas) return r;
  const varios = acompanar(filas);
  if (varios.length) {
    r.push({ titulo: 'Acompañar a quienes tienen dificultad en varias asignaturas', evidencia: `${varios.length} estudiantes tienen dificultad en dos o más asignaturas.`, hacer: 'Reúne a sus docentes y a orientación: cuando se repite, rara vez es solo la materia.' });
  }
  const areas = agrupar(filas, (f) => f.area).map(([area, g]) => ({ area, ...resumir(g) })).filter((a) => a.cruzadas >= 20);
  const inflada = [...areas].sort((a, b) => b.inflada - a.inflada)[0];
  if (inflada && inflada.inflada >= 20) {
    r.push({ titulo: `Revisar cómo se evalúa en ${inflada.area}`, evidencia: `En el ${inflada.inflada} % de los casos la nota va por encima de lo que se demuestra en la práctica.`, hacer: 'Propón al área revisar juntos qué pide cada actividad de la planilla y acordar evidencias comunes.' });
  }
  const oculta = [...areas].sort((a, b) => b.oculta - a.oculta)[0];
  if (oculta && oculta.oculta >= 20) {
    r.push({ titulo: `Mirar qué frena la nota en ${oculta.area}`, evidencia: `En el ${oculta.oculta} % de los casos se domina más de lo que dice la nota.`, hacer: 'Revisen entregas, plazos y criterios: la nota puede estar midiendo cumplimiento más que aprendizaje.' });
  }
  const tema = temas.find((t) => t.bajo >= t.estudiantes / 2);
  if (tema) {
    r.push({ titulo: `Apoyar «${tema.nombre}» en ${tema.grado}.º`, evidencia: `${tema.bajo} de ${tema.estudiantes} no llegan a la nota para aprobar en la práctica (${tema.asignatura}).`, hacer: 'Pide al área un refuerzo corto y compartido; revisen también si falta un saber del grado anterior.' });
  }
  const grados = agrupar(filas, (f) => f.grado).map(([grado, g]) => ({ grado, ...resumir(g) })).sort((a, b) => a.participacion - b.participacion);
  if (grados.length && grados[0].participacion < 60) {
    r.push({ titulo: `Impulsar la práctica en ${grados[0].grado}.º`, evidencia: `Solo el ${grados[0].participacion} % tiene práctica suficiente en sus asignaturas.`, hacer: 'Verifiquen cuentas, equipos y tiempos antes de pedir más trabajo; sin datos no se puede acompañar.' });
  }
  return r;
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarDireccion(institucion: string, periodo: string): Promise<DatosDireccion> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_proceso_direccion', { p_institucion: institucion, p_periodo: periodo });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as DatosDireccion;
}
