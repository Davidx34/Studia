// Consolidado del periodo: promedio, asignaturas perdidas, puesto y reprobacion. Funciones puras y la llamada.
import { createClient } from '@/lib/supabase/client';

export interface EstudianteConsolidado {
  id: string;
  nombre: string;
  grado: number;
  letra: string;
  /** Definitiva por nombre de asignatura. */
  notas: Record<string, number>;
}

export interface Consolidado {
  asignaturas: string[];
  estudiantes: EstudianteConsolidado[];
  /** true si solo se ven algunas materias (coordinador con areas): promedio, puesto y perdidas son solo de esas. */
  parcial?: boolean;
}

export interface Fila extends EstudianteConsolidado {
  promedio: number | null;
  perdidas: string[];
  /** Puesto por promedio dentro de lo que se este mirando; null sin notas. Los empates comparten puesto. */
  puesto: number | null;
}

export function calcular(estudiantes: readonly EstudianteConsolidado[], aprobacion: number): Fila[] {
  const filas: Fila[] = estudiantes.map((e) => {
    const valores = Object.values(e.notas);
    return {
      ...e,
      promedio: valores.length ? Math.round((valores.reduce((a, b) => a + b, 0) / valores.length) * 10) / 10 : null,
      perdidas: Object.entries(e.notas).filter(([, n]) => n < aprobacion).map(([a]) => a),
      puesto: null,
    };
  });
  const orden = filas.filter((f) => f.promedio !== null).sort((a, b) => (b.promedio as number) - (a.promedio as number));
  orden.forEach((f, i) => {
    f.puesto = i > 0 && orden[i - 1].promedio === f.promedio ? orden[i - 1].puesto : i + 1;
  });
  return filas;
}

type Rpc = (nombre: string, args?: Record<string, unknown>) => PromiseLike<{ data: unknown; error: { message: string; code?: string } | null }>;

export async function cargarConsolidado(institucion: string, periodo: string): Promise<Consolidado> {
  const cliente = createClient();
  const rpc = cliente.rpc.bind(cliente) as unknown as Rpc;
  const { data, error } = await rpc('escolar_consolidado', { p_institucion: institucion, p_periodo: periodo });
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return data as Consolidado;
}
