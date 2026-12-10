// Calculos de los reportes detallados: consolidado por estudiante con puesto, perdidas, acumulado, cuadro de desempeno, asistencia, recuperaciones y observador.
import { createClient } from '@/lib/supabase/client';
import { nombreGrupo } from './notas';
import { agruparPor, nivelDe, nombresNivel, porEstudiante, promedio, type Estudiante, type Nota } from './reporteGrafico';
import type { Nivel } from './reportes';

export interface FilaMatriz extends Estudiante {
  /** Puesto dentro de su curso por promedio; los empates comparten puesto. */
  puesto: number;
  notas: Record<string, number>;
}

export function matriz(notas: readonly Nota[], corte: number): FilaMatriz[] {
  const propias = new Map(agruparPor(notas, (x) => x.estudiante).map((g) => [g.clave, Object.fromEntries(g.notas.map((x) => [x.asignatura, x.n]))]));
  const estudiantes = porEstudiante(notas, corte);
  return estudiantes
    .map((e) => ({ ...e, puesto: 1 + estudiantes.filter((o) => o.curso === e.curso && o.promedio > e.promedio).length, notas: propias.get(e.id) as Record<string, number> }))
    .sort((a, b) => a.curso.localeCompare(b.curso, 'es', { numeric: true }) || a.puesto - b.puesto || a.nombre.localeCompare(b.nombre, 'es'));
}

/** Cuantos estudiantes de cada grupo pierden 0, 1, 2 o 3 o mas asignaturas. */
export function perdidasPorGrupo(notas: readonly Nota[], corte: number, por: (x: Nota) => string): { clave: string; cuentas: [number, number, number, number]; total: number }[] {
  return agruparPor(notas, por).map((g) => {
    const cuentas: [number, number, number, number] = [0, 0, 0, 0];
    for (const e of porEstudiante(g.notas, corte)) cuentas[Math.min(3, e.perdidas)] += 1;
    return { clave: g.clave, cuentas, total: cuentas[0] + cuentas[1] + cuentas[2] + cuentas[3] };
  });
}

export function acumulado(serie: readonly { etiqueta: string; notas: readonly Nota[] }[]): { asignatura: string; valores: (number | null)[]; promedio: number | null }[] {
  const asignaturas = Array.from(new Set(serie.flatMap((s) => s.notas.map((x) => x.asignatura))));
  return asignaturas.map((asignatura) => {
    const valores = serie.map((s) => promedio(s.notas.filter((x) => x.asignatura === asignatura)));
    return { asignatura, valores, promedio: promedio(serie.flatMap((s) => s.notas.filter((x) => x.asignatura === asignatura))) };
  });
}

export function cuadroNiveles(notas: readonly Nota[], corte: number, niveles: readonly Nivel[]) {
  const nombres = nombresNivel(niveles);
  return {
    nombres,
    filas: agruparPor(notas, (x) => x.asignatura).map((g) => ({ clave: g.clave, total: g.notas.length, promedio: promedio(g.notas), cuentas: nombres.map((_, i) => g.notas.filter((x) => nivelDe(x.n, corte, niveles) === i).length) })),
  };
}

interface DelEstudiante {
  estudiante: string;
  nombre: string;
  grado: number;
  letra: string;
}
export interface FilaAsistencia extends DelEstudiante {
  asignatura: string;
  clases: number;
  faltas: number;
  retardos: number;
  evasiones: number;
  justificadas: number;
}
export interface FilaRecuperacion extends DelEstudiante {
  asignatura: string;
  valor: number | null;
}
export interface FilaObservador extends DelEstudiante {
  caso: string;
  nivel: number;
  estado: string;
  fecha: string;
  faltas: string[];
}
export interface Complementos {
  asistencia: FilaAsistencia[];
  recuperaciones: FilaRecuperacion[];
  /** null si el cargo no ve el observador. */
  observador: FilaObservador[] | null;
}

export const cursoDe = (x: { grado: number; letra: string }) => nombreGrupo(x.grado, x.letra);

export function filtrarFilas<T extends { grado: number; letra: string; asignatura?: string }>(filas: readonly T[], grado: number | null, curso: string, asignatura: string): T[] {
  return filas.filter((x) => (grado === null || x.grado === grado) && (!curso || cursoDe(x) === curso) && (!asignatura || x.asignatura === undefined || x.asignatura === asignatura));
}

export interface TotalAsistencia {
  clave: string;
  clases: number;
  faltas: number;
  retardos: number;
  evasiones: number;
  justificadas: number;
  /** Porcentaje de registros sin falta ni evasion. */
  asistencia: number | null;
}

export function sumarAsistencia(filas: readonly FilaAsistencia[], por: (x: FilaAsistencia) => string): TotalAsistencia[] {
  const m = new Map<string, TotalAsistencia>();
  for (const f of filas) {
    const k = por(f);
    const t = m.get(k) ?? { clave: k, clases: 0, faltas: 0, retardos: 0, evasiones: 0, justificadas: 0, asistencia: null };
    t.clases += f.clases;
    t.faltas += f.faltas;
    t.retardos += f.retardos;
    t.evasiones += f.evasiones;
    t.justificadas += f.justificadas;
    t.asistencia = t.clases ? Math.round((1000 * (t.clases - t.faltas - t.evasiones)) / t.clases) / 10 : null;
    m.set(k, t);
  }
  return Array.from(m.values());
}

type Rpc = (nombre: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarComplementos(institucion: string, periodo: string, desde: string, hasta: string): Promise<Complementos> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_reporte_complementos', { p_institucion: institucion, p_periodo: periodo, p_desde: desde, p_hasta: hasta });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Complementos;
}
