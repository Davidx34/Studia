// Portal del estudiante: tipos, calculos para mostrar su desempeno y llamada. Todo es de lectura y de la propia cuenta.
import { createClient } from '@/lib/supabase/client';

export interface NivelE {
  nombre: string;
  sigla: string;
  desde: number;
}

export interface PeriodoMateria {
  numero: number;
  cerrado: boolean;
  valor: number;
  nivel: string | null;
  aprobada: boolean;
}

export interface MateriaE {
  asignatura: string;
  docente: string | null;
  periodos: PeriodoMateria[];
  actividades: { periodo: number; nombre: string; componente: string | null; valor: number | null }[];
}

export interface Resumen {
  yo: { id: string; nombre: string; grupo: string; grado: number; nota_aprobacion: number; anio: number; institucion: { id: string; nombre: string; color: string | null; logo_url: string | null } };
  niveles: NivelE[];
  periodos: { numero: number; nombre: string; cerrado: boolean }[];
  materias: MateriaE[];
  asistencia: { clases: number; asistio: number; falto: number; retardo: number; evasion: number; sin_justificar: number };
  horario: { dia: number; hora: number; asignatura: string }[];
  citaciones: { motivo: string; fecha_cita: string | null; estado: 'pendiente' | 'atendida' | 'no_asistio' }[];
  avisos: { titulo: string; cuerpo: string; fecha_evento: string | null; publicado_en: string }[];
}

export const DIAS = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'] as const;

/** El periodo que se esta viviendo: el primero abierto; si todos estan cerrados, el ultimo. */
export function periodoActual(periodos: Resumen['periodos']): number | null {
  if (periodos.length === 0) return null;
  return (periodos.find((p) => !p.cerrado) ?? periodos[periodos.length - 1]).numero;
}

/** Promedio de las definitivas de un periodo (las parciales cuentan si el periodo sigue abierto). null si aun no hay notas. */
export function promedioPeriodo(materias: readonly MateriaE[], numero: number): number | null {
  const v = materias.map((m) => m.periodos.find((p) => p.numero === numero)?.valor).filter((x): x is number => x !== undefined);
  return v.length === 0 ? null : Math.round(v.reduce((a, b) => a + b, 0) / v.length);
}

/** Materias por debajo de la nota de aprobacion en un periodo, de la mas baja a la mas alta. */
export function materiasEnRiesgo(materias: readonly MateriaE[], numero: number, aprobacion: number): { asignatura: string; valor: number }[] {
  return materias
    .map((m) => ({ asignatura: m.asignatura, valor: m.periodos.find((p) => p.numero === numero)?.valor }))
    .filter((x): x is { asignatura: string; valor: number } => x.valor !== undefined && x.valor < aprobacion)
    .sort((a, b) => a.valor - b.valor);
}

/** Indice (0 = el mas bajo) del nivel de un valor, segun los niveles del colegio (ordenados por `desde`). -1 si no hay niveles. */
export function indiceNivel(niveles: readonly NivelE[], valor: number): number {
  let i = -1;
  niveles.forEach((n, j) => {
    if (valor >= n.desde) i = j;
  });
  return i;
}

/** Cambio frente al periodo anterior con notas: positivo sube, negativo baja, null si no hay con que comparar. */
export function tendencia(materia: MateriaE): number | null {
  const p = materia.periodos;
  return p.length < 2 ? null : p[p.length - 1].valor - p[p.length - 2].valor;
}

/** Horario como filas por hora y columnas por dia. */
export function cuadroHorario(horario: Resumen['horario']): { horas: number[]; dias: number[]; celda: (dia: number, hora: number) => string } {
  const horas = Array.from(new Set(horario.map((h) => h.hora))).sort((a, b) => a - b);
  const dias = Array.from(new Set(horario.map((h) => h.dia))).sort((a, b) => a - b);
  return { horas, dias, celda: (dia, hora) => horario.find((h) => h.dia === dia && h.hora === hora)?.asignatura ?? '' };
}

type Rpc = (nombre: string) => PromiseLike<{ data: unknown; error: { message: string } | null }>;

/** null si la cuenta no es de un estudiante con matricula activa. */
export async function cargarMiResumen(): Promise<Resumen | null> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_mi_resumen');
  if (error) throw new Error(error.message);
  return (data as Resumen | null) ?? null;
}
