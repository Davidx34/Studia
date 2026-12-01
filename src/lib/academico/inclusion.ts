// Ajustes de inclusion: tipos, textos y llamadas. Informacion sensible de menores: aqui no se guarda nada en el navegador.
import { createClient } from '@/lib/supabase/client';

export type TipoAjuste = 'tiempo' | 'formato' | 'ubicacion' | 'evaluacion' | 'apoyo' | 'acceso' | 'comunicacion' | 'otro';

export const NOMBRE_TIPO_AJUSTE: Record<TipoAjuste, string> = {
  tiempo: 'Tiempo',
  formato: 'Formato del material',
  ubicacion: 'Ubicación en el aula',
  evaluacion: 'Forma de evaluar',
  apoyo: 'Apoyo de una persona',
  acceso: 'Acceso físico',
  comunicacion: 'Comunicación',
  otro: 'Otro',
};
export const TIPOS_AJUSTE = Object.keys(NOMBRE_TIPO_AJUSTE) as TipoAjuste[];

export interface Ajuste {
  id: string;
  tipo: TipoAjuste;
  descripcion: string;
  desde: string;
  hasta: string | null;
  con_familia: boolean;
}

export interface Inclusion {
  puede_gestionar: boolean;
  es_orientador: boolean;
  estudiantes: { id: string; nombre: string; grado: number; letra: string; ajustes: Ajuste[] }[];
  candidatos: { id: string; nombre: string; grado: number; letra: string }[];
}

/** Ajustes vigentes por estudiante, para la planilla (sin el motivo). */
export type AjustesCurso = Record<string, { tipo: TipoAjuste; descripcion: string }[]>;

/** Texto corto para el aviso junto al nombre en la planilla. */
export function resumenAjustes(lista: readonly { tipo: TipoAjuste; descripcion: string }[]): string {
  return lista.map((a) => `${NOMBRE_TIPO_AJUSTE[a.tipo]}: ${a.descripcion}`).join(' · ');
}

const MENSAJES: Record<string, string> = {
  sin_permiso: 'Tu rol no puede hacer esto.',
  datos_invalidos: 'Revisa la descripción (mínimo 5 letras) y que la fecha final no sea anterior a la inicial.',
};
export const mensajeInclusion = (e: unknown): string => MENSAJES[(e as Error)?.message ?? ''] ?? 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarInclusion = (institucion: string) => llamar<Inclusion>('escolar_inclusion', { p_institucion: institucion });
export const crearAjuste = (estudiante: string, d: { tipo: TipoAjuste; descripcion: string; desde: string; hasta: string; con_familia: boolean }) => llamar<string>('escolar_crear_ajuste', { p_estudiante: estudiante, p_datos: d });
export const finalizarAjuste = (ajuste: string) => llamar<void>('escolar_finalizar_ajuste', { p_ajuste: ajuste });
export const cargarAjustesCurso = (asignacion: string) => llamar<AjustesCurso>('escolar_ajustes_curso', { p_asignacion: asignacion });
export const leerReservada = (estudiante: string) => llamar<{ texto: string; actualizado_en: string } | null>('escolar_reservada_leer', { p_estudiante: estudiante });
export const guardarReservada = (estudiante: string, texto: string) => llamar<void>('escolar_reservada_guardar', { p_estudiante: estudiante, p_texto: texto });
