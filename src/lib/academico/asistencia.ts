// Asistencia y citaciones: tipos, llamadas y reglas puras.
import { createClient } from '@/lib/supabase/client';

export type EstadoAsistencia = 'asistio' | 'falto' | 'retardo' | 'evasion';
export type Justificacion = 'calamidad' | 'medica' | 'permitida';
export type EstadoCitacion = 'pendiente' | 'atendida' | 'no_asistio' | 'anulada';

export const ESTADOS: readonly { id: EstadoAsistencia; nombre: string; corto: string }[] = [
  { id: 'asistio', nombre: 'Asistió', corto: 'A' },
  { id: 'falto', nombre: 'Faltó', corto: 'F' },
  { id: 'retardo', nombre: 'Retardo', corto: 'R' },
  { id: 'evasion', nombre: 'Evasión', corto: 'E' },
];

export const JUSTIFICACIONES: readonly { id: Justificacion; nombre: string }[] = [
  { id: 'calamidad', nombre: 'Calamidad' },
  { id: 'medica', nombre: 'Médica' },
  { id: 'permitida', nombre: 'Permitida' },
];

export const NOMBRE_CITACION: Record<EstadoCitacion, string> = { pendiente: 'Pendiente', atendida: 'Atendida', no_asistio: 'No asistió', anulada: 'Anulada' };

export interface ListaClase {
  puede_editar: boolean;
  /** 0 = todavia no se ha tomado. */
  version: number;
  tomada_en: string | null;
  estudiantes: { id: string; nombre: string; estado: EstadoAsistencia | null; justificacion: Justificacion | null; abiertas: number }[];
}

export interface ParaCitar {
  estudiante: string;
  nombre: string;
  grado: number | null;
  letra: string | null;
  novedades: number;
  faltas: number;
  retardos: number;
  evasiones: number;
  ultima: string;
}

export interface Citacion {
  id: string;
  estudiante: string;
  nombre: string;
  motivo: string;
  novedades: number;
  fecha_cita: string | null;
  estado: EstadoCitacion;
  observaciones: string;
  creada_en: string;
}

export interface PanelCitaciones {
  umbral: number;
  puede_editar: boolean;
  para_citar: ParaCitar[];
  citaciones: Citacion[];
}

export interface Novedad {
  sesion: string;
  fecha: string;
  hora: number;
  asignatura: string;
  estado: EstadoAsistencia;
  justificacion: Justificacion | null;
  nota: string;
  citada: boolean;
}

export function contar(estados: readonly EstadoAsistencia[]): Record<EstadoAsistencia, number> {
  const total = { asistio: 0, falto: 0, retardo: 0, evasion: 0 };
  for (const e of estados) total[e] += 1;
  return total;
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;

export function motivoSugerido(p: Pick<ParaCitar, 'novedades' | 'faltas' | 'retardos' | 'evasiones'>): string {
  const partes = [
    p.faltas && plural(p.faltas, 'falta', 'faltas'),
    p.retardos && plural(p.retardos, 'retardo', 'retardos'),
    p.evasiones && plural(p.evasiones, 'evasión', 'evasiones'),
  ].filter(Boolean);
  return `${plural(p.novedades, 'novedad', 'novedades')} de asistencia sin justificar: ${partes.join(', ')}.`;
}

/** La fecha de hoy en Colombia, como AAAA-MM-DD. */
export const hoyColombia = (ahora: Date = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(ahora);

/** Una fecha sin hora (AAAA-MM-DD) para mostrar, sin que la zona horaria la corra un dia. */
export const fechaCorta = (dia: string): string => new Date(`${dia}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short', year: 'numeric' });

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarLista = (asignacion: string, fecha: string, hora: number) => llamar<ListaClase>('escolar_asistencia', { p_asignacion: asignacion, p_fecha: fecha, p_hora: hora });
export const guardarLista = (asignacion: string, fecha: string, hora: number, registros: { estudiante: string; estado: EstadoAsistencia }[], version: number) =>
  llamar<number>('escolar_guardar_asistencia', { p_asignacion: asignacion, p_fecha: fecha, p_hora: hora, p_registros: registros, p_version: version });
export const cargarCitaciones = (institucion: string) => llamar<PanelCitaciones>('escolar_citaciones', { p_institucion: institucion });
export const cargarNovedades = (estudiante: string) => llamar<Novedad[]>('escolar_novedades_estudiante', { p_estudiante: estudiante });
export const justificar = (sesion: string, estudiante: string, tipo: Justificacion | null, nota: string) =>
  llamar<void>('escolar_justificar', { p_sesion: sesion, p_estudiante: estudiante, p_tipo: tipo, p_nota: nota });
export const citar = (estudiante: string, motivo: string, fecha: string | null) => llamar<string>('escolar_citar', { p_estudiante: estudiante, p_motivo: motivo, p_fecha_cita: fecha });
export const actualizarCitacion = (citacion: string, estado: EstadoCitacion, fecha: string | null, observaciones: string) =>
  llamar<void>('escolar_actualizar_citacion', { p_citacion: citacion, p_estado: estado, p_fecha_cita: fecha, p_observaciones: observaciones });
