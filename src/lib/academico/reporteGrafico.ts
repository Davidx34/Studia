// Reportes graficos del SOI: todo se calcula a partir de las definitivas por estudiante y asignatura. Funciones puras y la llamada.
import { createClient } from '@/lib/supabase/client';
import { cargarConsolidado, type Consolidado, type EstudianteConsolidado } from './consolidado';
import { nombreGrupo } from './notas';
import { indiceNivel, type Nivel } from './reportes';

export interface Nota {
  estudiante: string;
  nombre: string;
  grado: number;
  curso: string;
  asignatura: string;
  n: number;
}

export function aplanar(estudiantes: readonly EstudianteConsolidado[]): Nota[] {
  return estudiantes.flatMap((e) => Object.entries(e.notas).map(([asignatura, n]) => ({ estudiante: e.id, nombre: e.nombre, grado: e.grado, curso: nombreGrupo(e.grado, e.letra), asignatura, n })));
}

export const filtrar = (notas: readonly Nota[], grado: number | null, asignatura: string): Nota[] => notas.filter((x) => (grado === null || x.grado === grado) && (!asignatura || x.asignatura === asignatura));

const redondo = (n: number) => Math.round(n * 10) / 10;
export const promedio = (notas: readonly Nota[]): number | null => (notas.length ? redondo(notas.reduce((s, x) => s + x.n, 0) / notas.length) : null);
export const pctReprobadas = (notas: readonly Nota[], corte: number): number | null => (notas.length ? redondo((100 * notas.filter((x) => x.n < corte).length) / notas.length) : null);

export function agruparPor(notas: readonly Nota[], por: (x: Nota) => string): { clave: string; notas: Nota[] }[] {
  const m = new Map<string, Nota[]>();
  for (const x of notas) {
    const k = por(x);
    const lista = m.get(k);
    if (lista) lista.push(x);
    else m.set(k, [x]);
  }
  return Array.from(m, ([clave, lista]) => ({ clave, notas: lista }));
}

export interface Estudiante {
  id: string;
  nombre: string;
  curso: string;
  promedio: number;
  perdidas: number;
}

export function porEstudiante(notas: readonly Nota[], corte: number): Estudiante[] {
  return agruparPor(notas, (x) => x.estudiante).map(({ clave, notas: l }) => ({ id: clave, nombre: l[0].nombre, curso: l[0].curso, promedio: promedio(l) as number, perdidas: l.filter((x) => x.n < corte).length }));
}

/** Nombres de los niveles: el primero es siempre «por debajo de la nota para aprobar», que se puede mover en el reporte. */
export function nombresNivel(niveles: readonly Nivel[]): string[] {
  return niveles.length > 1 ? niveles.map((n) => n.nombre) : ['Por debajo', 'Aprobado'];
}

export function nivelDe(nota: number, corte: number, niveles: readonly Nivel[]): number {
  if (nota < corte) return 0;
  return niveles.length > 1 ? Math.max(1, indiceNivel(niveles, nota)) : 1;
}

export function conclusiones(actual: readonly Nota[], anterior: readonly Nota[] | null, corte: number, comparar: (x: Nota) => string): string[] {
  const p = promedio(actual);
  if (p === null) return ['Todavía no hay notas con estos filtros.'];
  const coma = (n: number) => String(redondo(n)).replace('.', ',');
  const out: string[] = [];
  const antes = anterior ? promedio(anterior) : null;
  if (antes === null) out.push('No hay un periodo anterior con notas para comparar.');
  else if (Math.abs(p - antes) < 0.05) out.push('El promedio se mantiene igual que en el periodo anterior.');
  else out.push(`El promedio ${p > antes ? 'subió' : 'bajó'} ${coma(Math.abs(p - antes))} puntos frente al periodo anterior.`);
  const areas = agruparPor(actual, (x) => x.asignatura).map((g) => ({ clave: g.clave, v: pctReprobadas(g.notas, corte) as number })).sort((a, b) => b.v - a.v);
  if (areas.length > 1 && areas[0].v > 0) out.push(`${areas[0].clave} concentra más reprobación: ${coma(areas[0].v)} % de sus notas.`);
  const grupos = agruparPor(actual, comparar).map((g) => ({ clave: g.clave, v: promedio(g.notas) as number })).sort((a, b) => b.v - a.v);
  if (grupos.length > 1) out.push(`Entre ${grupos[0].clave} y ${grupos[grupos.length - 1].clave} hay ${coma(grupos[0].v - grupos[grupos.length - 1].v)} puntos de diferencia.`);
  const graves = porEstudiante(actual, corte).filter((e) => e.perdidas >= 3).length;
  if (graves > 0) out.push(graves === 1 ? '1 estudiante va perdiendo 3 o más asignaturas.' : `${graves} estudiantes van perdiendo 3 o más asignaturas.`);
  return out;
}

export const BLOQUES = {
  ideas: 'Conclusiones',
  cifras: 'Cifras clave',
  distribucion: 'Cómo se reparten las notas',
  ranking: 'Ranking de asignaturas',
  evolucion: 'Evolución por asignatura',
  barras: 'Promedio comparado',
  tendencia: 'Tendencia',
  niveles: 'Niveles por asignatura',
  calor: 'Mapa de calor',
  tabla: 'Tabla comparativa',
  riesgo: 'Estudiantes en riesgo',
  consolidado: 'Consolidado por estudiante',
  perdidas: 'Cuántas pierden',
  acumulado: 'Acumulado por periodos',
  desempeno: 'Cuadro de desempeño',
  honor: 'Cuadro de honor',
  asistencia: 'Asistencia',
  recuperaciones: 'Recuperaciones',
  observador: 'Observador',
  areas: 'Resultados por área',
  actividades: 'Detalle por actividades',
  dias: 'Asistencia por día',
  certificados: 'Constancias de recuperación',
  firmas: 'Firmas',
} as const;
export type Bloque = keyof typeof BLOQUES;

export interface Plantilla {
  nombre: string;
  detalle: string;
  /** En el orden en que salen en el reporte. */
  bloques: Bloque[];
  firmas?: string;
  nota?: string;
}

export const FIRMAS = 'Coordinación académica, Director(a) de grupo, Acudiente';

export const PLANTILLAS: Plantilla[] = [
  { nombre: 'Rendimiento general', detalle: 'Todo de un vistazo', bloques: ['ideas', 'cifras', 'distribucion', 'barras', 'tendencia', 'ranking', 'evolucion', 'niveles', 'calor', 'riesgo'] },
  { nombre: 'Panel gráfico', detalle: 'Solo gráficas', bloques: ['cifras', 'barras', 'tendencia', 'distribucion', 'ranking', 'evolucion', 'calor'] },
  { nombre: 'Consolidado por curso', detalle: 'Cursos y asignaturas cruzados', bloques: ['cifras', 'barras', 'calor', 'tabla', 'firmas'] },
  { nombre: 'Reprobación y riesgo', detalle: 'Quién necesita apoyo', bloques: ['ideas', 'cifras', 'niveles', 'riesgo'] },
  { nombre: 'Informe para acudientes', detalle: 'Claro y con firmas', bloques: ['cifras', 'tendencia', 'niveles', 'firmas'] },
  { nombre: 'Sábana de notas', detalle: 'Cada estudiante, con puesto', bloques: ['consolidado', 'firmas'] },
  { nombre: 'Comisión de evaluación', detalle: 'Para la reunión de cierre', bloques: ['cifras', 'perdidas', 'desempeno', 'recuperaciones', 'riesgo', 'honor', 'firmas'] },
  { nombre: 'Acumulado del año', detalle: 'Periodo a periodo', bloques: ['tendencia', 'acumulado', 'consolidado'] },
  { nombre: 'Asistencia', detalle: 'Faltas, retardos y evasiones', bloques: ['asistencia', 'dias', 'firmas'] },
  { nombre: 'Por áreas', detalle: 'Cada área por grado', bloques: ['areas', 'firmas'] },
  { nombre: 'Planilla detallada', detalle: 'Actividad por actividad', bloques: ['actividades', 'firmas'] },
  { nombre: 'Recuperaciones', detalle: 'Resumen y constancias', bloques: ['recuperaciones', 'certificados'] },
  { nombre: 'Convivencia', detalle: 'Casos del observador', bloques: ['observador', 'asistencia', 'firmas'] },
];

/** Lo guardado por la persona en su equipo; se descarta lo que no se entienda. */
export function leerPlantillas(texto: string | null): Plantilla[] {
  try {
    const v: unknown = JSON.parse(texto ?? '[]');
    if (!Array.isArray(v)) return [];
    return v.flatMap((p) => {
      const nombre = typeof p?.nombre === 'string' ? p.nombre.trim().slice(0, 40) : '';
      const bloques = Array.isArray(p?.bloques) ? (p.bloques.filter((b: unknown) => typeof b === 'string' && b in BLOQUES) as Bloque[]) : [];
      const texto = (v: unknown, tope: number) => (typeof v === 'string' ? v.slice(0, tope) : undefined);
      return nombre && bloques.length ? [{ nombre, detalle: 'Mi plantilla', bloques: Array.from(new Set(bloques)), firmas: texto(p.firmas, 200), nota: texto(p.nota, 300) }] : [];
    });
  } catch {
    return [];
  }
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarNotasReporte(institucion: string, periodo: string): Promise<Consolidado> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_reporte_notas', { p_institucion: institucion, p_periodo: periodo });
  // Sin la migracion 135 instalada, quien puede ver el consolidado sigue teniendo reportes.
  if (error?.code === 'PGRST202') return cargarConsolidado(institucion, periodo);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Consolidado;
}

/** Minimo, primer cuartil, mediana, tercer cuartil y maximo (interpolando). */
export function cuartiles(valores: readonly number[]): [number, number, number, number, number] | null {
  if (!valores.length) return null;
  const v = [...valores].sort((a, b) => a - b);
  const en = (t: number) => {
    const p = (v.length - 1) * t;
    const i = Math.floor(p);
    return Math.round((v[i] + ((v[i + 1] ?? v[i]) - v[i]) * (p - i)) * 10) / 10;
  };
  return [en(0), en(0.25), en(0.5), en(0.75), en(1)];
}
