// Portal de acudientes: tipos, llamadas y textos. Las funciones puras se prueban en familia.test.ts.
import { createClient } from '@/lib/supabase/client';
import type { TipoPqr } from './comunicacion';

export interface Hijo {
  id: string;
  nombre: string;
  acudiente: string;
  parentesco: string;
  grupo: string | null;
  institucion: { id: string; nombre: string; color: string | null; logo_url: string | null };
}

export interface MateriaFamilia {
  asignatura: string;
  valor: number;
  nivel: string | null;
  aprobada: boolean;
}

export interface DetalleHijo {
  umbral: number;
  periodos: { numero: number; nombre: string; materias: MateriaFamilia[] }[];
  asistencia: { clases: number; asistio: number; falto: number; retardo: number; evasion: number; sin_justificar: number };
  novedades: { fecha: string; hora: number; asignatura: string; estado: 'falto' | 'retardo' | 'evasion'; justificada: boolean }[];
  citaciones: { motivo: string; fecha_cita: string | null; estado: 'pendiente' | 'atendida' | 'no_asistio' }[];
  avisos: { titulo: string; cuerpo: string; fecha_evento: string | null; publicado_en: string }[];
}

export interface PqrFamilia {
  id: string;
  tipo: TipoPqr;
  asunto: string;
  detalle: string;
  estado: 'recibida' | 'en_tramite' | 'respondida' | 'cerrada';
  vence: string;
  creada_en: string;
  estudiante: string | null;
  respuestas: { texto: string; en: string }[];
}

export interface ModuloHijo {
  titulo: string;
  puntaje: number | null;
  completado: boolean;
}

export interface DetalleFamilia {
  en_curso: { numero: number; nombre: string; materias: { asignatura: string; valor: number; aprobada: boolean; actividades: { nombre: string; componente: string | null; valor: number | null }[] }[] }[];
  docentes: { asignatura: string; docente: string | null }[];
  horario: { dia: number; hora: number; asignatura: string }[];
  cuenta_vinculada: boolean;
  clases: { nombre: string; asignatura: string | null; docente: string | null; ultima: string | null; modulos: ModuloHijo[] }[];
}

/** Cuantos temas completo y el puntaje medio de los que intento (null si ninguno). */
export function avanceClase(modulos: readonly ModuloHijo[]): { total: number; completados: number; promedio: number | null } {
  const p = modulos.map((m) => m.puntaje).filter((x): x is number => x !== null);
  return { total: modulos.length, completados: modulos.filter((m) => m.completado).length, promedio: p.length ? Math.round(p.reduce((a, b) => a + b, 0) / p.length) : null };
}

export const NOMBRE_ESTADO_NOVEDAD = { falto: 'Faltó', retardo: 'Llegó tarde', evasion: 'Evasión' } as const;
export const NOMBRE_ESTADO_CITA = { pendiente: 'Pendiente', atendida: 'Atendida', no_asistio: 'No asistió' } as const;

/** Porcentaje de clases a las que asistio (llegar tarde cuenta como asistencia). null si aun no hay clases registradas. */
export function porcentajeAsistencia(a: DetalleHijo['asistencia']): number | null {
  return a.clases === 0 ? null : Math.round(((a.asistio + a.retardo) / a.clases) * 100);
}

const MENSAJES: Record<string, string> = {
  sin_permiso: 'Tu cuenta no tiene acceso a esta información.',
  datos_invalidos: 'Revisa el asunto (mínimo 5 letras) y el detalle (mínimo 10).',
  demasiadas: 'Ya enviaste 5 solicitudes en el último día. Intenta de nuevo mañana o comunícate con el colegio.',
  cuenta_no_disponible: 'No se pudo con ese correo: la cuenta no existe o no se puede usar para este estudiante.',
};
export const mensajeFamilia = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo completar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarHijos = () => llamar<Hijo[]>('escolar_familia');
export const cargarHijo = (id: string) => llamar<DetalleHijo>('escolar_familia_estudiante', { p_estudiante: id });
export const cargarDetalleFamilia = (id: string) => llamar<DetalleFamilia>('escolar_familia_detalle', { p_estudiante: id });
export const cargarMisPqr = () => llamar<PqrFamilia[]>('escolar_familia_pqr_lista');
export const presentarPqr = (estudiante: string, tipo: TipoPqr, asunto: string, detalle: string) =>
  llamar<string>('escolar_familia_pqr_crear', { p_estudiante: estudiante, p_tipo: tipo, p_asunto: asunto, p_detalle: detalle });
export const cargarAccesoAcudientes = (estudiante: string) => llamar<Record<string, boolean>>('escolar_acudientes_acceso', { p_estudiante: estudiante });
/** Correo vacio = quitar el acceso. */
export const vincularAcudiente = (acudiente: string, correo: string) => llamar<void>('escolar_vincular_acudiente', { p_acudiente: acudiente, p_correo: correo });
