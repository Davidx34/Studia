// Reglas de la planilla: leer lo que escribe el docente y calcular la definitiva del periodo.

export interface Componente {
  id: string;
  nombre: string;
  peso: number;
}

export interface Actividad {
  id: string;
  nombre: string;
  componente_id: string;
}

export interface Escala {
  min: number;
  max: number;
  aprobacion: number;
}

/** Texto de una casilla: null = borrar la nota, undefined = no es una nota valida. Solo enteros de la escala. */
export function leerNota(texto: string, escala: Escala): number | null | undefined {
  const t = texto.trim();
  if (t === '') return null;
  if (!/^\d{1,3}$/.test(t)) return undefined;
  const n = Number(t);
  return n >= escala.min && n <= escala.max ? n : undefined;
}

export interface Definitiva {
  /** null si no hay ninguna nota. */
  valor: number | null;
  /** Porcentaje del periodo con el que se calculo (100 = hay notas en todos los componentes). */
  conPeso: number;
}

/**
 * Cada componente es el promedio de sus actividades con nota; la definitiva pondera los componentes que tienen alguna nota.
 * Se redondea una sola vez, al final, y el medio sube (59,5 -> 60).
 */
export function definitiva(componentes: readonly Componente[], actividades: readonly Actividad[], notaDe: (actividadId: string) => number | null): Definitiva {
  let suma = 0;
  let peso = 0;
  for (const c of componentes) {
    const valores = actividades.filter((a) => a.componente_id === c.id).map((a) => notaDe(a.id)).filter((v): v is number => v !== null);
    if (valores.length === 0) continue;
    suma += (valores.reduce((a, b) => a + b, 0) / valores.length) * c.peso;
    peso += c.peso;
  }
  return { valor: peso === 0 ? null : Math.round(suma / peso + 1e-9), conPeso: peso };
}

/** Pegado desde una hoja de calculo: filas por salto de linea, columnas por tabulador. */
export function leerPegado(texto: string): string[][] {
  return texto.replace(/\r/g, '').replace(/\n+$/, '').split('\n').map((fila) => fila.split('\t'));
}

export function nombreGrupo(grado: number, letra: string): string {
  return `${grado === 0 ? 'Transición' : `${grado}.º`} ${letra}`;
}
