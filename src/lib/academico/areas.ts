// Areas de las asignaturas y alcance de cada coordinador.
import { createClient } from '@/lib/supabase/client';

export interface Areas {
  puede_editar: boolean;
  asignaturas: { id: string; nombre: string; area: string | null }[];
  coordinadores: { usuario: string; nombre: string | null; correo: string | null; areas: string[] }[];
}

/** Las areas que ya existen, sin repetir y en orden alfabetico (para sugerirlas al escribir). */
export function areasExistentes(a: Pick<Areas, 'asignaturas'>): string[] {
  return Array.from(new Set(a.asignaturas.map((s) => s.area).filter((x): x is string => !!x))).sort((x, y) => x.localeCompare(y, 'es'));
}

/** Texto del alcance de un coordinador. */
export const alcanceCoordinador = (areas: readonly string[]): string => (areas.length === 0 ? 'Todas las áreas' : areas.join(', '));

const MENSAJES: Record<string, string> = {
  sin_permiso: 'Solo rectoría o un coordinador sin restricción de área pueden cambiar esto.',
  datos_invalidos: 'El nombre del área debe tener entre 2 y 60 letras.',
  no_es_coordinador: 'Esa cuenta no es coordinadora de este colegio.',
};
export const mensajeAreas = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarAreas = (institucion: string) => llamar<Areas>('escolar_areas', { p_institucion: institucion });
export const ponerArea = (asignatura: string, area: string) => llamar<void>('escolar_poner_area', { p_asignatura: asignatura, p_area: area });
export const asignarAreas = (institucion: string, usuario: string, areas: string[]) => llamar<void>('escolar_asignar_areas', { p_institucion: institucion, p_usuario: usuario, p_areas: areas });
