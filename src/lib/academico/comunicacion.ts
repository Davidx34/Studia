// PQR y avisos con agenda: tipos, llamadas y reglas puras.
import { createClient } from '@/lib/supabase/client';

export type TipoPqr = 'peticion' | 'queja' | 'reclamo' | 'sugerencia';
export type EstadoPqr = 'recibida' | 'en_tramite' | 'respondida' | 'cerrada';

export const NOMBRE_TIPO: Record<TipoPqr, string> = { peticion: 'Petición', queja: 'Queja', reclamo: 'Reclamo', sugerencia: 'Sugerencia' };
export const NOMBRE_ESTADO_PQR: Record<EstadoPqr, string> = { recibida: 'Recibida', en_tramite: 'En trámite', respondida: 'Respondida', cerrada: 'Cerrada' };

export interface ListaPqr {
  puede_crear: boolean;
  puede_asignar: boolean;
  dias: number;
  responsables: { usuario: string; nombre: string | null }[];
  estudiantes: { id: string; nombre: string }[];
  pqr: { id: string; tipo: TipoPqr; asunto: string; estado: EstadoPqr; vence: string; creada_en: string; solicitante: string; vencida: boolean; asignada_a: string | null; es_mia: boolean }[];
}

export interface DetallePqr {
  detalle: string;
  contacto: string;
  estudiante: string | null;
  gestiones: { texto: string; estado: EstadoPqr; en: string; quien: string | null }[];
}

export interface Aviso {
  id: string;
  titulo: string;
  cuerpo: string;
  audiencia: 'todos' | 'directivos' | 'familias' | 'estudiantes';
  fecha_evento: string | null;
  publicado_en: string;
  quien: string | null;
}

/** Dias que faltan para una fecha (AAAA-MM-DD); negativo si ya paso. Se calcula con fechas sin hora para no depender de la zona. */
export function diasHasta(fecha: string, hoy: string): number {
  const a = Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1, Number(hoy.slice(8, 10)));
  const b = Date.UTC(Number(fecha.slice(0, 4)), Number(fecha.slice(5, 7)) - 1, Number(fecha.slice(8, 10)));
  return Math.round((b - a) / 86_400_000);
}

export function textoPlazo(p: Pick<ListaPqr['pqr'][number], 'estado' | 'vence'>, hoy: string): string {
  if (p.estado === 'respondida' || p.estado === 'cerrada') return '';
  const d = diasHasta(p.vence, hoy);
  return d < 0 ? `vencida hace ${-d} ${-d === 1 ? 'día' : 'días'}` : d === 0 ? 'vence hoy' : `vence en ${d} ${d === 1 ? 'día' : 'días'}`;
}

/** Agenda: los avisos con fecha de evento, de hoy en adelante y por fecha; el resto, por publicacion. */
export function separar(avisos: readonly Aviso[], hoy: string): { agenda: Aviso[]; noticias: Aviso[] } {
  const agenda = avisos.filter((a) => a.fecha_evento && a.fecha_evento >= hoy).sort((a, b) => (a.fecha_evento as string).localeCompare(b.fecha_evento as string));
  const noticias = avisos.filter((a) => !a.fecha_evento || a.fecha_evento < hoy).sort((a, b) => b.publicado_en.localeCompare(a.publicado_en));
  return { agenda, noticias };
}

const MENSAJES: Record<string, string> = {
  pqr_cerrada: 'Esa PQR ya está cerrada y no se reabre.',
  sin_permiso: 'Tu rol no puede hacer esto.',
  estudiante_invalido: 'El estudiante elegido no es válido.',
};
export const mensajeComunicacion = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarPqr = (institucion: string) => llamar<ListaPqr>('escolar_pqr_lista', { p_institucion: institucion });
export const crearPqr = (institucion: string, d: { tipo: TipoPqr; asunto: string; detalle: string; solicitante: string; contacto: string; estudiante: string }) => llamar<string>('escolar_pqr_crear', { p_institucion: institucion, p_datos: d });
export const detallePqr = (pqr: string) => llamar<DetallePqr>('escolar_pqr_detalle', { p_pqr: pqr });
export const gestionarPqr = (pqr: string, texto: string, estado: EstadoPqr, asignar: string | null) => llamar<void>('escolar_pqr_gestionar', { p_pqr: pqr, p_texto: texto, p_estado: estado, p_asignar: asignar });
export const cargarAvisos = (institucion: string) => llamar<{ puede_publicar: boolean; avisos: Aviso[] }>('escolar_avisos', { p_institucion: institucion });
export const publicarAviso = (institucion: string, d: { titulo: string; cuerpo: string; audiencia: string; fecha_evento: string }) => llamar<string>('escolar_publicar_aviso', { p_institucion: institucion, p_datos: d });
export const retirarAviso = (aviso: string) => llamar<void>('escolar_retirar_aviso', { p_aviso: aviso });
