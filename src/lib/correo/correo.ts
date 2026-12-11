// Correo interno del colegio: tipos, llamadas (migracion 139) y reglas puras de organizacion por cargo.
import { createClient } from '@/lib/supabase/client';

export type Tipo = 'rector' | 'coordinador' | 'secretaria' | 'orientador' | 'docente' | 'estudiante' | 'acudiente';
export type Categoria = 'actividad' | 'excusa' | 'notas' | 'cita' | 'convivencia' | 'permiso' | 'informacion' | 'otro';

export interface Persona {
  usuario: string;
  nombre: string;
  tipo: Tipo;
  /** «6-A». */
  cursos: string[];
  asignaturas: string[];
  areas: string[];
  /** Nombres de los acudidos, si es acudiente. */
  de: string[];
}

export interface Hilo {
  id: string;
  asunto: string;
  categoria: Categoria;
  ultimo_en: string;
  creado_por: string;
  leido: boolean;
  destacado: boolean;
  archivado: boolean;
  papelera: boolean;
  otros: string[];
  recibido: boolean;
  enviado: boolean;
  mensajes: number;
  extracto: string;
  ultimo_autor: string;
}

export interface Mensaje {
  autor: string;
  cuerpo: string;
  en: string;
}

export interface Contexto {
  colegio: string;
  yo: { usuario: string; nombre: string; tipo: Tipo; cursos: string[] };
  contactos: Persona[];
}

export interface Buzon {
  personas: Record<string, Persona>;
  hilos: Hilo[];
}

export const NOMBRE_TIPO: Record<Tipo, string> = { rector: 'Rectoría', coordinador: 'Coordinación', secretaria: 'Secretaría', orientador: 'Orientación', docente: 'Docente', estudiante: 'Estudiante', acudiente: 'Acudiente' };

export const NOMBRE_CATEGORIA: Record<Categoria, string> = { actividad: 'Actividad', excusa: 'Excusa', notas: 'Notas', cita: 'Cita o reunión', convivencia: 'Convivencia', permiso: 'Permiso', informacion: 'Información general', otro: 'Otro' };

/** Las categorias que cada cargo usa, en el orden en que le sirven. */
export function categoriasDe(tipo: Tipo): Categoria[] {
  if (tipo === 'estudiante') return ['actividad', 'excusa', 'notas', 'permiso', 'informacion', 'otro'];
  if (tipo === 'acudiente') return ['excusa', 'cita', 'notas', 'permiso', 'convivencia', 'informacion', 'otro'];
  if (tipo === 'docente') return ['actividad', 'notas', 'cita', 'convivencia', 'excusa', 'permiso', 'informacion', 'otro'];
  return ['informacion', 'cita', 'convivencia', 'permiso', 'excusa', 'notas', 'actividad', 'otro'];
}

/** Texto de partida para los asuntos mas comunes. */
export function plantilla(categoria: Categoria, tipo: Tipo): { asunto: string; cuerpo: string } {
  const familia = tipo === 'acudiente';
  const menor = familia || tipo === 'estudiante';
  if (categoria === 'excusa' && menor) return { asunto: 'Excusa por inasistencia', cuerpo: `Buenos días.\n\n${familia ? 'Mi acudido(a) no asistió' : 'No asistí'} el día ______ porque ______.\n\nGracias.` };
  if (categoria === 'cita' && familia) return { asunto: 'Solicitud de cita', cuerpo: 'Buenos días.\n\nQuisiera una reunión para hablar sobre ______. Puedo asistir ______.\n\nGracias.' };
  if (categoria === 'cita') return { asunto: 'Citación', cuerpo: 'Cordial saludo.\n\nLe cito el día ______ a las ______ en ______ para tratar ______.' };
  if (categoria === 'actividad' && tipo === 'estudiante') return { asunto: 'Duda sobre una actividad', cuerpo: 'Profe, buenos días.\n\nTengo una duda sobre la actividad ______: ______.' };
  if (categoria === 'actividad') return { asunto: 'Actividad: ', cuerpo: 'Cordial saludo.\n\nLa actividad ______ se entrega el ______.\n\nDebe incluir: ______.' };
  if (categoria === 'notas' && menor) return { asunto: 'Consulta sobre una nota', cuerpo: 'Buenos días.\n\nQuisiera revisar la nota de ______ porque ______.' };
  return { asunto: '', cuerpo: '' };
}

export type Carpeta = 'recibidos' | 'sin_leer' | 'destacados' | 'enviados' | 'archivados' | 'papelera' | `de_${Grupo}`;
export type Grupo = 'estudiantes' | 'docentes' | 'familias' | 'directivos';

export const GRUPO_DE: Record<Tipo, Grupo> = { rector: 'directivos', coordinador: 'directivos', secretaria: 'directivos', orientador: 'directivos', docente: 'docentes', estudiante: 'estudiantes', acudiente: 'familias' };
export const NOMBRE_GRUPO: Record<Grupo, string> = { estudiantes: 'Estudiantes', docentes: 'Docentes', familias: 'Familias', directivos: 'Directivos' };

/** Las bandejas por remitente que ve cada cargo, primero la que mas atiende. */
export function gruposDe(tipo: Tipo): Grupo[] {
  if (tipo === 'estudiante') return ['docentes', 'directivos'];
  if (tipo === 'acudiente') return ['docentes', 'directivos'];
  if (tipo === 'docente') return ['estudiantes', 'familias', 'docentes', 'directivos'];
  if (tipo === 'secretaria' || tipo === 'orientador') return ['familias', 'estudiantes', 'docentes', 'directivos'];
  return ['docentes', 'familias', 'estudiantes', 'directivos'];
}

export type Filtro = 'curso' | 'area' | 'docente' | 'asignatura';

/** Que filtros tienen sentido para cada cargo. */
export function filtrosDe(tipo: Tipo): Filtro[] {
  if (tipo === 'estudiante') return ['asignatura', 'docente'];
  if (tipo === 'acudiente') return ['curso', 'asignatura', 'docente'];
  if (tipo === 'docente') return ['curso'];
  return ['curso', 'area', 'docente'];
}

export interface Filtros {
  texto: string;
  categoria: Categoria | '';
  curso: string;
  area: string;
  docente: string;
  asignatura: string;
  desde: string;
  hasta: string;
}

export const SIN_FILTROS: Filtros = { texto: '', categoria: '', curso: '', area: '', docente: '', asignatura: '', desde: '', hasta: '' };

const plano = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function enCarpeta(h: Hilo, carpeta: Carpeta, personas: Record<string, Persona>): boolean {
  if (carpeta === 'papelera') return h.papelera;
  if (h.papelera) return false;
  if (carpeta === 'archivados') return h.archivado;
  if (carpeta === 'destacados') return h.destacado;
  if (carpeta === 'enviados') return h.enviado;
  if (h.archivado || !h.recibido) return false;
  if (carpeta === 'sin_leer') return !h.leido;
  if (carpeta === 'recibidos') return true;
  const grupo = carpeta.slice(3) as Grupo;
  return h.otros.some((u) => personas[u] && GRUPO_DE[personas[u].tipo] === grupo);
}

/** Fecha local AAAA-MM-DD de un instante, en la hora de Colombia. */
export const diaDe = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });

export function filtrarHilos(hilos: readonly Hilo[], carpeta: Carpeta, f: Filtros, personas: Record<string, Persona>): Hilo[] {
  const texto = plano(f.texto.trim());
  return hilos.filter((h) => {
    if (!enCarpeta(h, carpeta, personas)) return false;
    if (f.categoria && h.categoria !== f.categoria) return false;
    const dia = diaDe(h.ultimo_en);
    if ((f.desde && dia < f.desde) || (f.hasta && dia > f.hasta)) return false;
    const gente = h.otros.map((u) => personas[u]).filter(Boolean);
    if (f.curso && !gente.some((p) => (p.tipo === 'estudiante' || p.tipo === 'acudiente') && p.cursos.includes(f.curso))) return false;
    if (f.area && !gente.some((p) => p.areas.includes(f.area))) return false;
    if (f.docente && !h.otros.includes(f.docente)) return false;
    if (f.asignatura && !gente.some((p) => p.asignaturas.includes(f.asignatura))) return false;
    return !texto || plano([h.asunto, h.extracto, ...gente.map((p) => `${p.nombre} ${p.de.join(' ')}`)].join(' ')).includes(texto);
  });
}

/** Cuantos sin leer hay en cada carpeta. */
export function sinLeer(hilos: readonly Hilo[], carpetas: readonly Carpeta[], personas: Record<string, Persona>): Partial<Record<Carpeta, number>> {
  return Object.fromEntries(carpetas.map((c) => [c, hilos.filter((h) => !h.leido && enCarpeta(h, c, personas)).length]));
}

/** Segunda linea de una persona: cargo y contexto. */
export function describir(p: Persona): string {
  if (p.tipo === 'estudiante') return `Estudiante · ${p.cursos.join(', ')}`;
  if (p.tipo === 'acudiente') return `Acudiente de ${p.de.join(', ')}`;
  if (p.tipo === 'docente') return `Docente · ${p.asignaturas.join(', ') || 'sin asignaturas'}`;
  return NOMBRE_TIPO[p.tipo];
}

export const unicos = (listas: readonly (readonly string[])[]) => Array.from(new Set(listas.flat())).sort((a, b) => a.localeCompare(b, 'es', { numeric: true }));

const ERRORES: Record<string, string> = {
  sin_permiso: 'Tu cuenta no puede hacer esto.',
  destinatario_no_permitido: 'No puedes escribir a una de las personas elegidas.',
  destinatarios_invalidos: 'Revisa los destinatarios: elige al menos uno y no más del máximo permitido.',
  demasiados_envios: 'Enviaste muchos mensajes en la última hora. Intenta más tarde.',
};
export const mensajeDe = (e: unknown) => ERRORES[(e as Error)?.message] ?? 'No se pudo completar. Revisa tu conexión e intenta de nuevo.';

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

async function llamar<T>(nombre: string, args?: Record<string, unknown>): Promise<T> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc(nombre, args);
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as T;
}

export const cargarContextoCorreo = () => llamar<Contexto>('escolar_correo_contexto');
export const cargarBuzon = () => llamar<Buzon>('escolar_correo_lista');
export const abrirHilo = (hilo: string) => llamar<Mensaje[]>('escolar_correo_hilo', { p_hilo: hilo });
export const enviar = (para: string[], asunto: string, categoria: Categoria, cuerpo: string) => llamar<number>('escolar_correo_enviar', { p_para: para, p_asunto: asunto, p_categoria: categoria, p_cuerpo: cuerpo });
export const responder = (hilo: string, cuerpo: string) => llamar<void>('escolar_correo_responder', { p_hilo: hilo, p_cuerpo: cuerpo });
export type Accion = 'leido' | 'no_leido' | 'destacar' | 'quitar_destacado' | 'archivar' | 'desarchivar' | 'papelera' | 'restaurar';
export const marcar = (hilos: string[], accion: Accion) => llamar<void>('escolar_correo_marcar', { p_hilos: hilos, p_accion: accion });
export const contarSinLeer = () => llamar<number>('escolar_correo_sin_leer');
