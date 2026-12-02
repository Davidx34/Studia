// Seguimiento de coordinacion y trazabilidad del aprendizaje: tipos, alertas (hechos, no juicios) y llamadas.
import { createClient } from '@/lib/supabase/client';

export interface CursoSeguimiento {
  asignacion: string;
  grado: number;
  letra: string;
  asignatura: string;
  area: string | null;
  docente: string | null;
  estudiantes: number;
  actividades: number;
  notas: number;
  ultima_nota: string | null;
  clases: number;
  ultima_clase: string | null;
  promedio: number | null;
  reprobados: number;
  con_nota: number;
  comunicados: number;
  vinculada: boolean;
  modulos: number;
  ultimo_modulo: string | null;
  activos: number;
  puntaje_app: number | null;
}

export interface Seguimiento {
  alcance: string[];
  /** Materias perdidas desde las que un estudiante cuenta como en riesgo (1 si el alcance es una sola materia). */
  minimo?: number;
  cursos: CursoSeguimiento[];
  riesgo: { id: string; nombre: string; grupo: string | null; reprobadas: number; promedio: number; faltas: number; observaciones: number }[];
}

export interface ModuloTraza {
  id: string;
  titulo: string;
  publicado: string;
  intentaron: number;
  completaron: number;
  puntaje: number | null;
  intentos: number | null;
  aciertos: number | null;
}

export interface Trazabilidad {
  clase: string | null;
  estudiantes: number;
  con_cuenta: number;
  periodos: { numero: number; nombre: string; cerrado: boolean; promedio: number; reprobados: number; total: number }[];
  modulos: ModuloTraza[];
  conceptos: { concepto: string; respuestas: number; aciertos: number }[];
}

const dias = (desde: string, hoy: Date): number => Math.floor((hoy.getTime() - new Date(desde).getTime()) / 86_400_000);

/** Cosas que conviene revisar en un curso. Son hechos de lo registrado, no una calificacion del docente. */
export function alertasCurso(c: CursoSeguimiento, hoy: Date): string[] {
  const a: string[] = [];
  if (!c.docente) a.push('Sin docente asignado');
  if (c.actividades === 0) a.push('Sin actividades en el periodo');
  else if (c.estudiantes > 0 && c.notas < (c.actividades * c.estudiantes) / 2) a.push('Menos de la mitad de las notas registradas');
  if (c.ultima_clase === null) a.push('Sin asistencia registrada');
  else if (dias(c.ultima_clase, hoy) > 14) a.push(`Sin asistencia hace ${dias(c.ultima_clase, hoy)} días`);
  if (c.con_nota > 0 && c.reprobados / c.con_nota >= 0.4) a.push(`${Math.round((c.reprobados / c.con_nota) * 100)} % por debajo de la nota de aprobación`);
  if (c.vinculada && c.modulos > 0 && c.activos === 0) a.push('La clase de la app no tiene actividad en 14 días');
  return a;
}

/** Senales de un tema frente al anterior, para revisar el orden o la forma de ensenarlo. */
export function alertasModulo(m: ModuloTraza, anterior: ModuloTraza | null, conCuenta: number): string[] {
  const a: string[] = [];
  if (conCuenta > 0 && m.intentaron === 0) return ['Nadie lo ha intentado'];
  if (m.puntaje !== null && m.puntaje < 60) a.push('Puntaje bajo: revisar cómo se explica o qué se necesita antes');
  if (m.intentos !== null && m.intentos >= 2.5) a.push('Necesita muchos intentos');
  if (anterior && anterior.intentaron >= 4 && m.intentaron < anterior.intentaron * 0.6) a.push('Cae la participación frente al tema anterior');
  return a;
}

/** Resumen de una lista de cursos: cuantos tienen algo por revisar y el promedio general. */
export function resumenSeguimiento(cursos: readonly CursoSeguimiento[], hoy: Date): { cursos: number; conAlertas: number; promedio: number | null; vinculados: number } {
  const p = cursos.filter((c) => c.promedio !== null);
  const total = p.reduce((n, c) => n + c.con_nota, 0);
  return {
    cursos: cursos.length,
    conAlertas: cursos.filter((c) => alertasCurso(c, hoy).length > 0).length,
    promedio: total === 0 ? null : Math.round(p.reduce((n, c) => n + (c.promedio as number) * c.con_nota, 0) / total),
    vinculados: cursos.filter((c) => c.vinculada).length,
  };
}

type Rpc = (nombre: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarSeguimiento = (institucion: string, periodo: string) => llamar<Seguimiento>('escolar_coordinacion', { p_institucion: institucion, p_periodo: periodo });
export const cargarTrazabilidad = (asignacion: string) => llamar<Trazabilidad>('escolar_trazabilidad', { p_asignacion: asignacion });
