// Permisos, comunicados de curso y citaciones de ida y vuelta: tipos, textos y llamadas.
import { createClient } from '@/lib/supabase/client';

export type TipoPermiso = 'ausencia' | 'salida_temprana' | 'llegada_tarde' | 'otro';
export type EstadoPermiso = 'pendiente' | 'aprobado' | 'rechazado' | 'cancelado';

export const NOMBRE_TIPO_PERMISO: Record<TipoPermiso, string> = { ausencia: 'Ausencia', salida_temprana: 'Salida temprana', llegada_tarde: 'Llegada tarde', otro: 'Otro' };
export const NOMBRE_ESTADO_PERMISO: Record<EstadoPermiso, string> = { pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado', cancelado: 'Cancelado' };
export const TONO_PERMISO: Record<EstadoPermiso, string> = { pendiente: 'bg-cat3/15 text-cat3', aprobado: 'bg-success/15 text-success', rechazado: 'bg-danger/15 text-danger', cancelado: 'bg-surface-2 text-fg-muted' };

export interface Gestiones {
  citaciones: { id: string; motivo: string; fecha_cita: string | null; estado: 'pendiente' | 'atendida' | 'no_asistio'; confirmacion: 'asistire' | 'no_puedo' | null; nota: string }[];
  comunicados: { id: string; titulo: string; cuerpo: string; asignatura: string; en: string; requiere_autorizacion: boolean; fecha_limite: string | null; abierta: boolean; respuesta: { acepta: boolean; nota: string } | null }[];
  permisos: { id: string; tipo: TipoPermiso; desde: string; hasta: string; motivo: string; estado: EstadoPermiso; respuesta: string }[];
}

export interface Permisos {
  puede_resolver: boolean;
  permisos: { id: string; estudiante: string; grupo: string | null; tipo: TipoPermiso; desde: string; hasta: string; estado: EstadoPermiso; solicitado_en: string; motivo: string | null; respuesta: string | null }[];
}

export interface Comunicados {
  puede_publicar: boolean;
  estudiantes: { id: string; nombre: string }[];
  comunicados: { id: string; titulo: string; cuerpo: string; en: string; requiere_autorizacion: boolean; fecha_limite: string | null; para_estudiantes: boolean; respuestas: { estudiante: string; acepta: boolean; nota: string }[] }[];
}

export interface CitacionCurso {
  id: string;
  estudiante: string;
  motivo: string;
  fecha_cita: string | null;
  estado: 'pendiente' | 'atendida' | 'no_asistio';
  confirmacion: 'asistire' | 'no_puedo' | null;
  nota: string;
}

export interface ComunicadoEstudiante {
  titulo: string;
  cuerpo: string;
  asignatura: string;
  en: string;
}

/** «Del 3 dic al 5 dic» o un solo dia. Las fechas llegan como AAAA-MM-DD. */
export function rangoFechas(desde: string, hasta: string, formato: (d: string) => string): string {
  return desde === hasta ? formato(desde) : `del ${formato(desde)} al ${formato(hasta)}`;
}

/** Cuenta autorizaciones: cuantos si, cuantos no y cuantos faltan por responder. */
export function resumenAutorizacion(total: number, respuestas: readonly { acepta: boolean }[]): { si: number; no: number; faltan: number } {
  const si = respuestas.filter((r) => r.acepta).length;
  const no = respuestas.length - si;
  return { si, no, faltan: Math.max(0, total - si - no) };
}

const MENSAJES: Record<string, string> = {
  sin_permiso: 'Tu cuenta no puede hacer esto.',
  datos_invalidos: 'Revisa los datos: falta texto, o las fechas no son válidas.',
  demasiadas: 'Ya enviaste 10 solicitudes en el último día. Comunícate con el colegio.',
  plazo_vencido: 'El plazo para responder ya venció.',
  ya_resuelto: 'Ese permiso ya fue resuelto.',
};
export const mensajePermisos = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo completar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown> = {}): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarGestiones = (estudiante: string) => llamar<Gestiones>('escolar_familia_gestiones', { p_estudiante: estudiante });
export const confirmarCitacion = (citacion: string, respuesta: 'asistire' | 'no_puedo', nota: string) => llamar<void>('escolar_familia_confirmar_citacion', { p_citacion: citacion, p_respuesta: respuesta, p_nota: nota });
export const autorizar = (comunicado: string, estudiante: string, acepta: boolean, nota: string) => llamar<void>('escolar_familia_autorizar', { p_comunicado: comunicado, p_estudiante: estudiante, p_acepta: acepta, p_nota: nota });
export const pedirPermiso = (estudiante: string, d: { tipo: TipoPermiso; desde: string; hasta: string; motivo: string }) => llamar<string>('escolar_familia_permiso_crear', { p_estudiante: estudiante, p_datos: d });
export const cancelarPermiso = (permiso: string) => llamar<void>('escolar_familia_permiso_cancelar', { p_permiso: permiso });
export const cargarPermisos = (institucion: string) => llamar<Permisos>('escolar_permisos', { p_institucion: institucion });
export const resolverPermiso = (permiso: string, aprueba: boolean, respuesta: string) => llamar<void>('escolar_resolver_permiso', { p_permiso: permiso, p_aprueba: aprueba, p_respuesta: respuesta });
export const cargarComunicados = (asignacion: string) => llamar<Comunicados>('escolar_comunicados', { p_asignacion: asignacion });
export const publicarComunicado = (asignacion: string, d: { titulo: string; cuerpo: string; requiere_autorizacion: boolean; fecha_limite: string; para_estudiantes: boolean }) => llamar<string>('escolar_publicar_comunicado', { p_asignacion: asignacion, p_datos: d });
export const retirarComunicado = (comunicado: string) => llamar<void>('escolar_retirar_comunicado', { p_comunicado: comunicado });
export const citarDocente = (asignacion: string, estudiante: string, motivo: string, fecha: string | null) => llamar<string>('escolar_citar_docente', { p_asignacion: asignacion, p_estudiante: estudiante, p_motivo: motivo, p_fecha_cita: fecha });
export const citacionesCurso = (asignacion: string) => llamar<CitacionCurso[]>('escolar_citaciones_curso', { p_asignacion: asignacion });
export const misComunicados = () => llamar<ComunicadoEstudiante[]>('escolar_mis_comunicados');
