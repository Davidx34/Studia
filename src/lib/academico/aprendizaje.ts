// Cruce con la app de aprendizaje: tipos, llamadas y la propuesta de nota. Funciones puras salvo las llamadas.
import { createClient } from '@/lib/supabase/client';

export interface EstudianteAprendizaje {
  id: string;
  nombre: string;
  vinculado: boolean;
  inscrito: boolean;
  /** Mejor puntaje (0 a 100) por modulo en que intento algo. */
  puntajes: Record<string, number>;
  completados: number;
  ultima: string | null;
}

export interface Aprendizaje {
  puede_vincular: boolean;
  puede_vincular_cuentas: boolean;
  clase: { id: string; nombre: string } | null;
  candidatas: { id: string; nombre: string }[];
  modulos: { id: string; titulo: string }[];
  estudiantes: EstudianteAprendizaje[];
}

export interface FilaPanorama {
  asignacion: string;
  grado: number;
  letra: string;
  asignatura: string;
  vinculada: boolean;
  modulos: number;
  ultima_publicacion: string | null;
  vinculados: number;
  con_datos: number;
  activos: number;
  completado: number | null;
  promedio: number | null;
}

export interface Propuesta {
  id: string;
  nombre: string;
  /** null = sin propuesta (no vinculado o sin nada hecho en los modulos elegidos). */
  valor: number | null;
  hechos: number;
  elegidos: number;
}

/**
 * Nota propuesta por estudiante: promedio de sus mejores puntajes en los modulos elegidos. Por defecto solo cuenta los que hizo y marca
 * cuantos hizo de los elegidos; con `sinHacerCuentaCero` los que no hizo valen 0. Nunca baja de la nota minima de la escala.
 */
export function proponerNotas(estudiantes: readonly EstudianteAprendizaje[], modulos: readonly string[], opciones: { sinHacerCuentaCero: boolean; minima: number }): Propuesta[] {
  return estudiantes.map((e) => {
    const hechos = modulos.filter((m) => e.puntajes[m] !== undefined);
    let valor: number | null = null;
    if (e.vinculado && modulos.length > 0 && hechos.length > 0) {
      const suma = hechos.reduce((n, m) => n + e.puntajes[m], 0);
      const promedio = suma / (opciones.sinHacerCuentaCero ? modulos.length : hechos.length);
      valor = Math.max(opciones.minima, Math.min(100, Math.round(promedio)));
    }
    return { id: e.id, nombre: e.nombre, valor, hechos: hechos.length, elegidos: modulos.length };
  });
}

/** Panorama agrupado por grado y asignatura (sumando los cursos), promediando por estudiante vinculado. */
export function agruparPanorama(filas: readonly FilaPanorama[]) {
  const g = new Map<string, { grado: number; asignatura: string; cursos: number; vinculados_cursos: number; estudiantes: number; con_datos: number; activos: number; sumaCompletado: number; sumaPromedio: number; nCompletado: number; nPromedio: number; ultima: string | null }>();
  for (const f of filas) {
    const k = `${f.grado}|${f.asignatura}`;
    const a = g.get(k) ?? { grado: f.grado, asignatura: f.asignatura, cursos: 0, vinculados_cursos: 0, estudiantes: 0, con_datos: 0, activos: 0, sumaCompletado: 0, sumaPromedio: 0, nCompletado: 0, nPromedio: 0, ultima: null };
    a.cursos += 1;
    if (f.vinculada) a.vinculados_cursos += 1;
    a.estudiantes += f.vinculados;
    a.con_datos += f.con_datos;
    a.activos += f.activos;
    if (f.completado !== null) { a.sumaCompletado += f.completado * f.vinculados; a.nCompletado += f.vinculados; }
    if (f.promedio !== null) { a.sumaPromedio += f.promedio * f.con_datos; a.nPromedio += f.con_datos; }
    if (f.ultima_publicacion && (!a.ultima || f.ultima_publicacion > a.ultima)) a.ultima = f.ultima_publicacion;
    g.set(k, a);
  }
  return Array.from(g.values())
    .map((a) => ({ ...a, completado: a.nCompletado ? Math.round(a.sumaCompletado / a.nCompletado) : null, promedio: a.nPromedio ? Math.round(a.sumaPromedio / a.nPromedio) : null }))
    .sort((x, y) => x.grado - y.grado || x.asignatura.localeCompare(y.asignatura, 'es'));
}

const MENSAJES: Record<string, string> = {
  clase_no_disponible: 'Esa clase no es tuya o no está activa.',
  cuenta_no_disponible: 'No se pudo con ese correo: no existe, no es de estudiante o ya está vinculada.',
  sin_permiso: 'Tu rol no puede hacer esto.',
};
export const mensajeAprendizaje = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarAprendizaje = (asignacion: string) => llamar<Aprendizaje>('escolar_aprendizaje', { p_asignacion: asignacion });
export const vincularClase = (asignacion: string, clase: string | null) => llamar<void>('escolar_vincular_clase', { p_asignacion: asignacion, p_clase: clase });
export const vincularEstudiante = (persona: string, correo: string) => llamar<void>('escolar_vincular_estudiante', { p_persona: persona, p_correo: correo });
export const cargarPanorama = (institucion: string) => llamar<FilaPanorama[]>('escolar_panorama_aprendizaje', { p_institucion: institucion });
