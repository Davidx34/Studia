// Logros, boletin y promocion: tipos, llamadas y las cuentas del acumulado.
import { createClient } from '@/lib/supabase/client';

export interface PlanillaLogros {
  puede_editar: boolean;
  logros: { id: string; texto: string }[];
  estudiantes: { id: string; nombre: string; logros: string[]; observacion: string }[];
}

export interface PesoPeriodo {
  numero: number;
  peso: number;
}

export interface AsignaturaBoletin {
  nombre: string;
  docente: string | null;
  /** Definitiva por numero de periodo. */
  notas: Record<string, number>;
  logros: string[];
  observacion: string | null;
}

export interface EstudianteBoletin {
  id: string;
  nombre: string;
  asignaturas: AsignaturaBoletin[];
  asistencia: { faltas: number; retardos: number; evasiones: number; justificadas: number };
}

export interface Boletines {
  max_reprobadas: number;
  periodos: PesoPeriodo[];
  periodos_del_anio: number;
  estudiantes: EstudianteBoletin[];
}

/** Acumulado ponderado por el peso de los periodos que tienen nota, redondeado una vez (el medio sube). */
export function acumulado(notas: Record<string, number>, periodos: readonly PesoPeriodo[]): number | null {
  let suma = 0;
  let peso = 0;
  for (const p of periodos) {
    const n = notas[String(p.numero)];
    if (n === undefined || n === null) continue;
    suma += n * p.peso;
    peso += p.peso;
  }
  return peso === 0 ? null : Math.round(suma / peso + 1e-9);
}

export type Promocion = 'promovido' | 'no_promovido' | 'en_curso';

export const NOMBRE_PROMOCION: Record<Promocion, string> = { promovido: 'Promovido', no_promovido: 'No promovido', en_curso: 'Año en curso' };

/**
 * Asignaturas perdidas por acumulado y el resultado. Solo hay resultado cuando se pidio el ultimo periodo y cada asignatura
 * tiene nota en todos: antes de eso es «año en curso», para no anunciar una promocion con datos a medias.
 */
export function promocion(e: EstudianteBoletin, b: Pick<Boletines, 'periodos' | 'periodos_del_anio' | 'max_reprobadas'>, aprobacion: number): { estado: Promocion; perdidas: string[] } {
  const perdidas = e.asignaturas.filter((a) => (acumulado(a.notas, b.periodos) ?? aprobacion) < aprobacion).map((a) => a.nombre);
  const completo = b.periodos.length === b.periodos_del_anio && e.asignaturas.length > 0 && e.asignaturas.every((a) => b.periodos.every((p) => a.notas[String(p.numero)] !== undefined));
  return { estado: !completo ? 'en_curso' : perdidas.length > b.max_reprobadas ? 'no_promovido' : 'promovido', perdidas };
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarLogros = (asignacion: string, periodo: string) => llamar<PlanillaLogros>('escolar_logros', { p_asignacion: asignacion, p_periodo: periodo });
/** texto null anula el logro. */
export const guardarLogro = (asignacion: string, periodo: string, texto: string | null, logro?: string) =>
  llamar<string>('escolar_guardar_logro', { p_asignacion: asignacion, p_periodo: periodo, p_texto: texto, p_logro: logro ?? null });
export const marcarLogro = (asignacion: string, logro: string, estudiantes: string[], marcar: boolean) =>
  llamar<void>('escolar_marcar_logro', { p_asignacion: asignacion, p_logro: logro, p_estudiantes: estudiantes, p_marcar: marcar });
export const observarBoletin = (asignacion: string, periodo: string, estudiante: string, texto: string) =>
  llamar<void>('escolar_observar_boletin', { p_asignacion: asignacion, p_periodo: periodo, p_estudiante: estudiante, p_texto: texto });
export const cargarBoletines = (asignacion: string, periodo: string) => llamar<Boletines>('escolar_boletines', { p_asignacion: asignacion, p_periodo: periodo });
