// Recuperaciones y ajustes del colegio: tipos, llamadas y reglas puras (las mismas que valida la base).
import { createClient } from '@/lib/supabase/client';

export interface Recuperaciones {
  puede_editar: boolean;
  maxima: number;
  desde: string | null;
  hasta: string | null;
  /** Hoy no se puede registrar notas del periodo (no aplica a coordinacion). */
  fuera_de_plazo: boolean;
  cerrado?: boolean;
  /** `final` ya trae la recuperacion y, en un periodo cerrado, las reglas congeladas. */
  estudiantes: { id: string; nombre: string; definitiva: number | null; final?: number | null; recuperacion: number | null; nota: string }[];
}

/** La recuperacion solo cambia una definitiva perdida: queda en la mayor de las dos, sin pasar del maximo. */
export function efectiva(definitiva: number | null, recuperacion: number | null, aprobacion: number, maxima: number): number | null {
  if (definitiva === null || recuperacion === null || definitiva >= aprobacion) return definitiva;
  return Math.max(definitiva, Math.min(recuperacion, maxima));
}

export interface Ajustes {
  puede_editar: boolean;
  nombre: string;
  lema: string;
  color: string | null;
  logo_url: string | null;
  foto_url: string | null;
  nota_aprobacion: number;
  max_reprobadas: number;
  umbral_citacion: number;
  recuperacion_maxima: number;
  niveles: { orden: number; nombre: string; sigla: string; desde: number }[];
  componentes: { id: string; nombre: string; peso: number }[];
  periodos: { id: string; nombre: string; peso: number; cerrado: boolean; registro_desde: string | null; registro_hasta: string | null }[];
}

const suma = (v: readonly { peso: number }[]) => v.reduce((n, x) => n + (x.peso || 0), 0);

/** Lo que impide guardar, en palabras. Vacio = se puede guardar. */
export function problemas(a: Ajustes, escala: { min: number; max: number }): string[] {
  const lista: string[] = [];
  if (a.nombre.trim().length < 3) lista.push('El nombre del colegio es muy corto.');
  for (const url of [a.logo_url, a.foto_url]) if (url && !/^https:\/\/\S+$/.test(url)) lista.push('Las direcciones de imágenes deben empezar por https://');
  if (!(a.nota_aprobacion > escala.min && a.nota_aprobacion <= escala.max)) lista.push(`La nota para aprobar debe estar entre ${escala.min + 1} y ${escala.max}.`);
  if (a.niveles.some((n, i) => i > 1 && n.desde <= a.niveles[i - 1].desde)) lista.push('Cada nivel debe empezar por encima del anterior.');
  if (a.niveles.length > 2 && a.niveles[2].desde <= a.nota_aprobacion) lista.push('El tercer nivel debe empezar por encima de la nota para aprobar.');
  if (a.niveles.some((n) => n.desde > escala.max)) lista.push(`Ningún nivel puede empezar por encima de ${escala.max}.`);
  if (a.niveles.some((n) => !n.nombre.trim() || !n.sigla.trim() || n.sigla.trim().length > 4)) lista.push('Cada nivel necesita nombre y una sigla de hasta 4 letras.');
  if (a.componentes.some((c) => !c.nombre.trim() || !(c.peso >= 1))) lista.push('Cada componente necesita nombre y un porcentaje.');
  if (suma(a.componentes) !== 100) lista.push(`Los componentes suman ${suma(a.componentes)} %: deben sumar 100 %.`);
  if (suma(a.periodos) !== 100) lista.push(`Los periodos suman ${suma(a.periodos)} %: deben sumar 100 %.`);
  if (a.periodos.some((p) => p.registro_desde && p.registro_hasta && p.registro_desde > p.registro_hasta)) lista.push('Un plazo termina antes de empezar.');
  return Array.from(new Set(lista));
}

/** El primer nivel empieza en la nota minima y el segundo en la de aprobacion. */
export function ajustarNiveles(a: Ajustes, minima: number): Ajustes {
  return { ...a, niveles: a.niveles.map((n, i) => (i === 0 ? { ...n, desde: minima } : i === 1 ? { ...n, desde: a.nota_aprobacion } : n)) };
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarRecuperaciones = (asignacion: string, periodo: string) => llamar<Recuperaciones>('escolar_recuperaciones', { p_asignacion: asignacion, p_periodo: periodo });
export const guardarRecuperacion = (asignacion: string, periodo: string, estudiante: string, valor: number | null, nota: string) =>
  llamar<void>('escolar_guardar_recuperacion', { p_asignacion: asignacion, p_periodo: periodo, p_estudiante: estudiante, p_valor: valor, p_nota: nota });
export const cargarAjustes = (institucion: string) => llamar<Ajustes>('escolar_ajustes', { p_institucion: institucion });
export const guardarAjustes = (institucion: string, a: Ajustes) => llamar<void>('escolar_guardar_ajustes', { p_institucion: institucion, p_datos: a });
