// Llamadas a las funciones public.escolar_* (migracion 106). Las tablas no se leen directamente.
import { createClient } from '@/lib/supabase/client';
import type { Cambio, Respuesta } from './cola';
import type { FilaResumen, Nivel } from './reportes';
import type { Actividad, Componente } from './notas';

export interface Asignacion {
  id: string;
  grado: number;
  letra: string;
  asignatura: string;
  docente: string | null;
}

export interface Periodo {
  id: string;
  numero: number;
  nombre: string;
  cerrado: boolean;
}

export interface Institucion {
  id: string;
  nombre: string;
  lema: string;
  logo_url: string | null;
  foto_url: string | null;
  color: string | null;
  es_demo: boolean;
  escala_min: number;
  escala_max: number;
  nota_aprobacion: number;
  roles: string[];
  anio: number;
  periodos: Periodo[];
  componentes: Componente[];
  asignaciones: Asignacion[];
}

export interface Contexto {
  usuario: string;
  instituciones: Institucion[];
}

export interface Planilla {
  puede_editar: boolean;
  cerrado: boolean;
  actividades: Actividad[];
  estudiantes: { id: string; nombre: string }[];
  notas: [string, string, number | null, number][];
}

// Las funciones nuevas no estan en los tipos generados de la base.
type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args?: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarContexto = () => llamar<Contexto>('escolar_contexto');
export const cargarPlanilla = (asignacion: string, periodo: string) => llamar<Planilla>('escolar_planilla', { p_asignacion: asignacion, p_periodo: periodo });
export const guardarNotas = (asignacion: string, cambios: Cambio[]) => llamar<Respuesta[]>('escolar_guardar_notas', { p_asignacion: asignacion, p_cambios: cambios });
export const guardarActividad = (asignacion: string, periodo: string, componente: string, nombre: string, actividad?: string) =>
  llamar<string>('escolar_guardar_actividad', { p_asignacion: asignacion, p_periodo: periodo, p_componente: componente, p_nombre: nombre, p_actividad: actividad ?? null });
export const anularActividad = (actividad: string) => llamar<void>('escolar_anular_actividad', { p_actividad: actividad });

export interface Historial {
  actual: { valor: number | null; en: string; quien: string | null } | null;
  cambios: { anterior: number | null; nuevo: number | null; en: string; quien: string | null }[];
}

export const cargarNiveles = (institucion: string) => llamar<Nivel[]>('escolar_niveles', { p_institucion: institucion });
export const cargarHistorial = (actividad: string, estudiante: string) => llamar<Historial>('escolar_historial', { p_actividad: actividad, p_estudiante: estudiante });
export const cargarResumen = (institucion: string, periodo: string) => llamar<FilaResumen[]>('escolar_resumen', { p_institucion: institucion, p_periodo: periodo });
