// Tablero del rector: cifras agregadas y las prioridades que salen de ellas. Los umbrales estan aqui para ajustarlos con el colegio.
import { createClient } from '@/lib/supabase/client';
import type { Pendientes } from './secretaria';

export interface Tablero {
  matricula: { activos: number; retirados: number };
  tendencia: { numero: number; promedio: number; estudiantes: number; con_reprobadas: number; en_riesgo: number }[];
  grados: { grado: number; promedio: number; estudiantes: number; en_riesgo: number }[];
  areas: { area: string; promedio: number; reprobacion: number }[];
  asistencia: Partial<Record<'actual' | 'anterior', { registros: number; presentes: number; sin_justificar: number }>>;
  convivencia: Record<string, number>;
  registro: { cursos: number; sin_docente: number; sin_notas: number; sin_asistencia: number };
  aprendizaje: { cursos_conectados: number; con_cuenta: number };
  pendientes: Pendientes;
}

export const UMBRALES = { riesgo: 10, caidaPromedio: 3, reprobacionArea: 25, asistencia: 90, caidaAsistencia: 3, retiro: 5, registro: 10 };

export interface Prioridad {
  nivel: 'alta' | 'media';
  titulo: string;
  detalle: string;
  href: string;
}

export const porcentajeDe = (parte: number, total: number): number | null => (total === 0 ? null : Math.round((parte / total) * 100));

export const asistenciaDe = (t: Tablero['asistencia'][keyof Tablero['asistencia']]): number | null => (t ? porcentajeDe(t.presentes, t.registros) : null);

/** Lo que merece atencion, primero lo alto. Cada punto dice la cifra de la que sale. */
export function prioridades(t: Tablero): Prioridad[] {
  const out: Prioridad[] = [];
  const ultimo = t.tendencia[t.tendencia.length - 1];
  const anterior = t.tendencia[t.tendencia.length - 2];
  if (ultimo) {
    const p = porcentajeDe(ultimo.en_riesgo, ultimo.estudiantes) ?? 0;
    if (p >= UMBRALES.riesgo) out.push({ nivel: 'alta', titulo: 'Estudiantes en riesgo de perder el año', detalle: `${ultimo.en_riesgo} de ${ultimo.estudiantes} (${p} %) superan el máximo de materias reprobadas.`, href: '/academico/coordinacion' });
    if (anterior && anterior.promedio - ultimo.promedio >= UMBRALES.caidaPromedio) out.push({ nivel: 'alta', titulo: 'Cayó el promedio del colegio', detalle: `De ${anterior.promedio} a ${ultimo.promedio} frente al periodo anterior.`, href: '/academico/reportes' });
  }
  const areas = t.areas.filter((a) => a.reprobacion >= UMBRALES.reprobacionArea).slice(0, 3);
  if (areas.length > 0) out.push({ nivel: 'media', titulo: 'Áreas con más reprobación', detalle: areas.map((a) => `${a.area} ${a.reprobacion} %`).join(' · '), href: '/academico/coordinacion' });
  const ahora = asistenciaDe(t.asistencia.actual);
  const antes = asistenciaDe(t.asistencia.anterior);
  if (ahora !== null && ahora < UMBRALES.asistencia) out.push({ nivel: 'alta', titulo: 'Asistencia baja', detalle: `${ahora} % en los últimos 30 días.`, href: '/academico/asistencia' });
  else if (ahora !== null && antes !== null && antes - ahora >= UMBRALES.caidaAsistencia) out.push({ nivel: 'media', titulo: 'La asistencia está bajando', detalle: `De ${antes} % a ${ahora} % frente a los 30 días anteriores.`, href: '/academico/asistencia' });
  const total = t.matricula.activos + t.matricula.retirados;
  const retiro = porcentajeDe(t.matricula.retirados, total) ?? 0;
  if (retiro >= UMBRALES.retiro) out.push({ nivel: 'media', titulo: 'Retiros en el año', detalle: `${t.matricula.retirados} estudiantes (${retiro} %).`, href: '/academico/estudiantes' });
  if (t.pendientes.pqr_vencidas > 0) out.push({ nivel: 'alta', titulo: 'PQR vencidas', detalle: `${t.pendientes.pqr_vencidas} sin responder dentro del plazo.`, href: '/academico/pqr' });
  if (t.registro.sin_docente > 0) out.push({ nivel: 'alta', titulo: 'Cursos sin docente', detalle: `${t.registro.sin_docente} de ${t.registro.cursos}.`, href: '/academico/carga' });
  if ((porcentajeDe(t.registro.sin_notas, t.registro.cursos) ?? 0) >= UMBRALES.registro) out.push({ nivel: 'media', titulo: 'Cursos sin notas en el periodo', detalle: `${t.registro.sin_notas} de ${t.registro.cursos}.`, href: '/academico/coordinacion' });
  if ((porcentajeDe(t.registro.sin_asistencia, t.registro.cursos) ?? 0) >= UMBRALES.registro) out.push({ nivel: 'media', titulo: 'Cursos sin asistencia en 14 días', detalle: `${t.registro.sin_asistencia} de ${t.registro.cursos}.`, href: '/academico/coordinacion' });
  if (t.pendientes.permisos > 0) out.push({ nivel: 'media', titulo: 'Permisos por resolver', detalle: `${t.pendientes.permisos} esperando respuesta.`, href: '/academico/permisos' });
  return out.sort((a, b) => (a.nivel === b.nivel ? 0 : a.nivel === 'alta' ? -1 : 1));
}

type Rpc = (nombre: string, args: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarTablero(institucion: string, periodo: string): Promise<Tablero> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_tablero', { p_institucion: institucion, p_periodo: periodo });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Tablero;
}
