// Secretaria: certificados y constancias, directorio y bandeja de pendientes.
import { createClient } from '@/lib/supabase/client';

export type TipoCertificado = 'estudio' | 'notas' | 'retiro';

export const NOMBRE_CERTIFICADO: Record<TipoCertificado, string> = { estudio: 'Constancia de estudio', notas: 'Certificado de notas', retiro: 'Constancia de retiro' };

export interface DatosCertificado {
  estudiante: string;
  documento: string | null;
  grado: number;
  letra: string;
  anio: number;
  institucion: string;
  desde: string | null;
  retiro_en: string | null;
  periodos: { nombre: string; materias: { asignatura: string; valor: number; nivel: string | null }[] }[];
}

export interface Certificado {
  id: string;
  tipo: TipoCertificado;
  anio: number;
  consecutivo: number;
  datos: DatosCertificado;
  emitido_en: string;
  anulado_en: string | null;
  motivo_anulacion: string;
  emitio: string | null;
}

export interface Certificados {
  puede_emitir: boolean;
  estudiantes: { id: string; nombre: string; grupo: string; estado: 'activa' | 'retirada' }[];
  certificados: Certificado[];
}

export interface Directorio {
  personal: { nombre: string | null; correo: string | null; roles: string[] }[];
  estudiantes: { nombre: string; grado: number; letra: string; acudiente: string | null; parentesco: string | null; telefono: string | null; correo: string | null }[];
}

export interface Pendientes {
  permisos: number;
  pqr_abiertas: number;
  pqr_vencidas: number;
  citaciones_sin_respuesta: number;
  citaciones_no_pueden: number;
  sin_acudiente: number;
  sin_documento: number;
  cursos_sin_docente: number;
}

export const folio = (c: Pick<Certificado, 'anio' | 'consecutivo'>): string => `${c.anio}-${String(c.consecutivo).padStart(4, '0')}`;

/** Que se puede emitir para un estudiante segun su matricula. */
export const tiposPosibles = (estado: 'activa' | 'retirada'): TipoCertificado[] => (estado === 'activa' ? ['estudio', 'notas'] : ['retiro']);

/** El parrafo que certifica. La fecha de retiro llega como marca de tiempo; se muestra el dia. */
export function textoCertificado(c: Pick<Certificado, 'tipo' | 'datos'>, fecha: (d: string) => string): string {
  const d = c.datos;
  const quien = `${d.estudiante}${d.documento ? `, identificado(a) con documento ${d.documento},` : ''}`;
  const grupo = `grado ${d.grado}.º, grupo ${d.letra}, año lectivo ${d.anio}`;
  if (c.tipo === 'estudio') return `Que ${quien} se encuentra con matrícula activa en ${grupo}.`;
  if (c.tipo === 'retiro') return `Que ${quien} estuvo matriculado(a) en ${grupo}${d.retiro_en ? ` y fue retirado(a) el ${fecha(d.retiro_en.slice(0, 10))}` : ''}.`;
  return `Que ${quien}${quien.endsWith(',') ? '' : ','} matriculado(a) en ${grupo}, obtuvo las siguientes valoraciones definitivas en los periodos ya cerrados:`;
}

const MENSAJES: Record<string, string> = {
  sin_permiso: 'Solo rectoría y secretaría pueden hacer esto.',
  no_corresponde: 'Ese documento no corresponde al estado de la matrícula.',
  sin_periodos_cerrados: 'Todavía no hay periodos cerrados con notas para certificar.',
  datos_invalidos: 'Escribe un motivo de al menos 5 letras.',
};
export const mensajeSecretaria = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo completar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarCertificados = (institucion: string) => llamar<Certificados>('escolar_certificados', { p_institucion: institucion });
export const emitirCertificado = (estudiante: string, tipo: TipoCertificado) => llamar<string>('escolar_emitir_certificado', { p_estudiante: estudiante, p_tipo: tipo });
export const anularCertificado = (certificado: string, motivo: string) => llamar<void>('escolar_anular_certificado', { p_certificado: certificado, p_motivo: motivo });
export const cargarDirectorio = (institucion: string) => llamar<Directorio>('escolar_directorio', { p_institucion: institucion });
export const cargarPendientes = (institucion: string) => llamar<Pendientes>('escolar_pendientes', { p_institucion: institucion });
