// Altas, retiros, docentes y accesos: llamadas y mensajes de error en palabras.
import { createClient } from '@/lib/supabase/client';
import type { FilaImportada } from './importar';

export interface Accesos {
  puede_editar: boolean;
  miembros: { usuario: string; nombre: string | null; correo: string | null; rol: string }[];
  docentes: { id: string; nombre: string; con_cuenta: boolean; cursos: number }[];
}

export const NOMBRE_ROL: Record<string, string> = { rector: 'Rectoría', coordinador: 'Coordinación', secretaria: 'Secretaría', orientador: 'Orientación', docente: 'Docente' };

const MENSAJES: Record<string, string> = {
  cuenta_no_disponible: 'No se pudo con ese correo: la cuenta no existe en Stud.ia, no es de profesor o ya está vinculada.',
  ultimo_coordinador: 'Siempre debe quedar al menos una persona con coordinación.',
  curso_invalido: 'El curso no es válido (grado 0 a 11 y una letra).',
  sin_anio_activo: 'El colegio no tiene un año lectivo activo.',
  nombre_invalido: 'El nombre es muy corto o muy largo.',
  motivo_invalido: 'Escribe un motivo (de 3 a 300 letras).',
  ya_esta_en_el_curso: 'El estudiante ya está en ese curso.',
  sin_permiso: 'Tu rol no puede hacer esto.',
};

/** Traduce el error de la base a una frase; «fila_7_invalida» dice cual fila. */
export function mensajeDeError(e: unknown): string {
  const texto = (e as Error)?.message ?? '';
  const fila = texto.match(/^fila_(\d+)_invalida$/);
  if (fila) return `La fila ${Number(fila[1]) + 1} de la hoja no es válida (el número cuenta el encabezado). No se cargó nada.`;
  return MENSAJES[texto] ?? 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.';
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarAccesos = (institucion: string) => llamar<Accesos>('escolar_accesos', { p_institucion: institucion });
export const importarEstudiantes = (institucion: string, filas: FilaImportada[]) => llamar<{ creados: number; omitidos: { fila: number; motivo: string }[] }>('escolar_importar_estudiantes', { p_institucion: institucion, p_filas: filas });
export const crearEstudiante = (institucion: string, grado: number, letra: string, datos: Record<string, string>) => llamar<string>('escolar_crear_estudiante', { p_institucion: institucion, p_grado: grado, p_letra: letra, p_datos: datos });
export const retirarEstudiante = (estudiante: string, motivo: string) => llamar<void>('escolar_retirar_estudiante', { p_estudiante: estudiante, p_motivo: motivo });
export const cambiarGrupo = (estudiante: string, grado: number, letra: string) => llamar<void>('escolar_cambiar_grupo', { p_estudiante: estudiante, p_grado: grado, p_letra: letra });
export const crearDocente = (institucion: string, nombres: string, apellidos: string) => llamar<string>('escolar_crear_docente', { p_institucion: institucion, p_nombres: nombres, p_apellidos: apellidos });
export const vincularDocente = (persona: string, correo: string) => llamar<void>('escolar_vincular_docente', { p_persona: persona, p_correo: correo });
export const darRol = (institucion: string, correo: string, rol: string) => llamar<void>('escolar_dar_rol', { p_institucion: institucion, p_correo: correo, p_rol: rol });
export const quitarRol = (institucion: string, usuario: string, rol: string) => llamar<void>('escolar_quitar_rol', { p_institucion: institucion, p_usuario: usuario, p_rol: rol });
export const guardarAsignatura = (institucion: string, nombre: string) => llamar<void>('escolar_guardar_asignatura', { p_institucion: institucion, p_nombre: nombre });
