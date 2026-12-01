// Estudiantes (ficha y acudientes), carga academica y horarios: tipos, llamadas y utilidades puras.
import { createClient } from '@/lib/supabase/client';

export interface EstudianteLista {
  id: string;
  nombre: string;
  grado: number;
  letra: string;
}

export interface Acudiente {
  id: string | null;
  nombre: string;
  parentesco: string;
  telefono: string;
  correo: string;
  principal: boolean;
}

export interface Ficha {
  nombre: string;
  grado: number;
  letra: string;
  ver_contacto: boolean;
  puede_editar: boolean;
  documento: string | null;
  fecha_nacimiento: string | null;
  acudientes: Acudiente[];
  notas: { periodo: number; asignatura: string; valor: number }[];
  asistencia: { faltas: number; retardos: number; evasiones: number; justificadas: number };
  citaciones: number | null;
  observaciones: number;
}

export interface AsignacionCarga {
  id: string;
  grupo: string;
  grado: number;
  letra: string;
  asignatura: string;
  docente: string | null;
  docente_nombre: string | null;
}

export interface Carga {
  puede_editar: boolean;
  docentes: { id: string; nombre: string }[];
  asignaciones: AsignacionCarga[];
  /** [grupo, dia 1-6, hora, asignacion] */
  horario: [string, number, number, string][];
}

export const DIAS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes'] as const;

/** Las notas de la ficha como tabla: una fila por asignatura, una columna por periodo con notas. */
export function tablaDeNotas(notas: Ficha['notas']): { periodos: number[]; filas: { asignatura: string; valores: Record<number, number> }[] } {
  const periodos = Array.from(new Set(notas.map((n) => n.periodo))).sort((a, b) => a - b);
  const filas = new Map<string, Record<number, number>>();
  for (const n of notas) {
    const fila = filas.get(n.asignatura) ?? {};
    fila[n.periodo] = n.valor;
    filas.set(n.asignatura, fila);
  }
  return { periodos, filas: Array.from(filas, ([asignatura, valores]) => ({ asignatura, valores })) };
}

/** Horas semanales por docente. */
export function horasPorDocente(carga: Pick<Carga, 'asignaciones' | 'horario'>): Map<string, number> {
  const docenteDe = new Map(carga.asignaciones.map((a) => [a.id, a.docente]));
  const horas = new Map<string, number>();
  for (const [, , , asignacion] of carga.horario) {
    const d = docenteDe.get(asignacion);
    if (d) horas.set(d, (horas.get(d) ?? 0) + 1);
  }
  return horas;
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarEstudiantes = (institucion: string) => llamar<EstudianteLista[]>('escolar_estudiantes', { p_institucion: institucion });
export const cargarFicha = (estudiante: string) => llamar<Ficha>('escolar_ficha', { p_estudiante: estudiante });
export const guardarFicha = (estudiante: string, datos: Pick<Ficha, 'documento' | 'fecha_nacimiento' | 'acudientes'>) => llamar<void>('escolar_guardar_ficha', { p_estudiante: estudiante, p_datos: datos });
export const cargarCarga = (institucion: string) => llamar<Carga>('escolar_carga', { p_institucion: institucion });
export const asignarDocente = (asignacion: string, docente: string | null) => llamar<void>('escolar_asignar_docente', { p_asignacion: asignacion, p_docente: docente });
export const ponerHorario = (grupo: string, dia: number, hora: number, asignacion: string | null) =>
  llamar<void>('escolar_poner_horario', { p_grupo: grupo, p_dia: dia, p_hora: hora, p_asignacion: asignacion });
