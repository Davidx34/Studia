// Observador de convivencia: tipos, llamadas y la regla de que le falta a un reporte.
import { createClient } from '@/lib/supabase/client';

export type EstadoCaso = 'abierta' | 'en_seguimiento' | 'cerrada' | 'anulada';

export const NIVEL_CASO: Record<number, string> = { 1: 'Tipo I', 2: 'Tipo II', 3: 'Tipo III' };
export const NOMBRE_ESTADO: Record<EstadoCaso, string> = { abierta: 'Abierta', en_seguimiento: 'En seguimiento', cerrada: 'Cerrada', anulada: 'Anulada' };

export interface DelCatalogo {
  id: string;
  nivel: number;
  descripcion: string;
}

export interface PanelObservador {
  puede_gestionar: boolean;
  tipos: DelCatalogo[];
  consecuencias: DelCatalogo[];
  estudiantes: { id: string; nombre: string; grado: number; letra: string }[];
  observaciones: { id: string; nivel: number; ocurrida_en: string; estado: EstadoCaso; privada: boolean; estudiantes: string[] | null; faltas: string[] | null }[];
}

export interface DetalleCaso {
  relato: string;
  reportada_por: string | null;
  consecuencias: string[];
  seguimientos: { texto: string; estado: EstadoCaso; en: string; quien: string | null }[];
}

export interface Reporte {
  nivel: number;
  /** Fecha y hora local (campo datetime-local). */
  ocurrida_en: string;
  tipos: string[];
  consecuencias: string[];
  estudiantes: string[];
  relato: string;
  privada: boolean;
}

export const RELATO_MINIMO = 10;

/** Lo que falta para poder guardar, en palabras. Vacio = completo. */
export function faltantes(r: Reporte): string[] {
  return [
    !r.ocurrida_en && 'fecha y hora',
    !r.nivel && 'nivel del caso',
    r.tipos.length === 0 && 'tipo de falta',
    r.estudiantes.length === 0 && 'estudiantes implicados',
    r.relato.trim().length < RELATO_MINIMO && 'relato de los hechos',
  ].filter((x): x is string => Boolean(x));
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarObservador = (institucion: string) => llamar<PanelObservador>('escolar_observador', { p_institucion: institucion });
export const reportar = (institucion: string, r: Reporte) => llamar<string>('escolar_reportar', { p_institucion: institucion, p_datos: { ...r, ocurrida_en: new Date(r.ocurrida_en).toISOString() } });
export const cargarCaso = (observacion: string) => llamar<DetalleCaso>('escolar_observacion', { p_observacion: observacion });
export const anotarSeguimiento = (observacion: string, texto: string, estado: EstadoCaso | null) =>
  llamar<void>('escolar_seguimiento', { p_observacion: observacion, p_texto: texto, p_estado: estado });
