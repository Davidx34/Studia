// Agregados de los reportes a partir de escolar_resumen. Funciones puras.

export interface Nivel {
  nombre: string;
  sigla: string;
  desde: number;
}

export interface FilaResumen {
  asignacion: string;
  grado: number;
  letra: string;
  asignatura: string;
  estudiantes: number;
  /** Estudiantes con definitiva y suma de esas definitivas. */
  con_nota: number;
  suma: number;
  /** Estudiantes por nivel, del mas bajo al mas alto. */
  niveles: number[];
  esperadas: number;
  puestas: number;
}

export interface Agregado {
  clave: string;
  promedio: number | null;
  con_nota: number;
  /** Definitivas en el nivel mas bajo (perdidas). */
  perdidas: number;
  niveles: number[];
  esperadas: number;
  puestas: number;
}

/** Indice del nivel de una nota, o -1 si no alcanza ninguno. `niveles` va ordenado por `desde`. */
export function indiceNivel(niveles: readonly Nivel[], nota: number): number {
  let i = -1;
  while (i + 1 < niveles.length && niveles[i + 1].desde <= nota) i += 1;
  return i;
}

function sumar(clave: string, filas: readonly FilaResumen[]): Agregado {
  const niveles = [0, 0, 0, 0, 0, 0];
  let suma = 0;
  let con = 0;
  let esperadas = 0;
  let puestas = 0;
  for (const f of filas) {
    f.niveles.forEach((n, i) => (niveles[i] += n));
    suma += f.suma;
    con += f.con_nota;
    esperadas += f.esperadas;
    puestas += f.puestas;
  }
  return { clave, promedio: con ? Math.round((suma / con) * 10) / 10 : null, con_nota: con, perdidas: niveles[0], niveles, esperadas, puestas };
}

export const total = (filas: readonly FilaResumen[]): Agregado => sumar('total', filas);

/** Agrupa conservando el orden en que llegan las filas. */
export function agrupar(filas: readonly FilaResumen[], por: (f: FilaResumen) => string): Agregado[] {
  const grupos = new Map<string, FilaResumen[]>();
  for (const f of filas) {
    const k = por(f);
    const lista = grupos.get(k);
    if (lista) lista.push(f);
    else grupos.set(k, [f]);
  }
  return Array.from(grupos, ([k, v]) => sumar(k, v));
}

export const porcentaje = (parte: number, todo: number): number => (todo ? Math.round((parte / todo) * 100) : 0);

/** Texto CSV que Excel en español abre bien: punto y coma, decimales con coma y comillas cuando hacen falta. */
export function aCsv(filas: readonly (readonly (string | number | null)[])[]): string {
  const celda = (v: string | number | null) => {
    let t = v === null ? '' : typeof v === 'number' ? String(v).replace('.', ',') : v;
    // Un texto que empiece como formula se escribe como texto.
    if (typeof v === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[";\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return filas.map((f) => f.map(celda).join(';')).join('\r\n');
}
