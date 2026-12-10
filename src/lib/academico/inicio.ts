// Tableros de inicio del SOI: lo que se calcula a partir de las definitivas, el resumen por curso y el seguimiento. Funciones puras.
import { alertasCurso, type CursoSeguimiento } from './coordinacion';
import { nombreGrupo } from './notas';
import { pctReprobadas, porEstudiante, promedio, type Nota } from './reporteGrafico';
import { porcentaje, type FilaResumen } from './reportes';

export interface TarjetaCurso {
  asignacion: string;
  curso: string;
  asignatura: string;
  estudiantes: number;
  promedio: number | null;
  cambio: number | null;
  debajo: number;
  registrado: number;
  faltan: number;
  niveles: number[];
}

const delCurso = (notas: readonly Nota[], curso: string, asignatura: string) => notas.filter((x) => x.curso === curso && x.asignatura === asignatura);
const diferencia = (a: number | null, b: number | null) => (a === null || b === null ? null : Math.round((a - b) * 10) / 10);

export function tarjetasCurso(filas: readonly FilaResumen[], notas: readonly Nota[], anteriores: readonly Nota[], corte: number): TarjetaCurso[] {
  return filas.map((f) => {
    const curso = nombreGrupo(f.grado, f.letra);
    const ahora = delCurso(notas, curso, f.asignatura);
    return {
      asignacion: f.asignacion,
      curso,
      asignatura: f.asignatura,
      estudiantes: f.estudiantes,
      promedio: promedio(ahora),
      cambio: diferencia(promedio(ahora), promedio(delCurso(anteriores, curso, f.asignatura))),
      debajo: ahora.filter((x) => x.n < corte).length,
      registrado: porcentaje(f.puestas, f.esperadas),
      faltan: Math.max(0, f.esperadas - f.puestas),
      niveles: f.niveles,
    };
  });
}

export interface Caida {
  id: string;
  nombre: string;
  curso: string;
  antes: number;
  ahora: number;
}

/** Quienes bajaron al menos `minimo` puntos, comparando solo las asignaturas que tienen nota en los dos periodos. */
export function bajaron(notas: readonly Nota[], anteriores: readonly Nota[], corte: number, minimo = 8): Caida[] {
  const clave = (x: Nota) => `${x.estudiante}|${x.asignatura}`;
  const previas = new Set(anteriores.map(clave));
  const comunes = notas.filter((x) => previas.has(clave(x)));
  const actuales = new Set(comunes.map(clave));
  const antes = new Map(porEstudiante(anteriores.filter((x) => actuales.has(clave(x))), corte).map((e) => [e.id, e.promedio]));
  return porEstudiante(comunes, corte)
    .map((e) => ({ id: e.id, nombre: e.nombre, curso: e.curso, antes: antes.get(e.id) as number, ahora: e.promedio }))
    .filter((e) => e.antes - e.ahora >= minimo)
    .sort((a, b) => b.antes - b.ahora - (a.antes - a.ahora));
}

export const cifrasDe = (notas: readonly Nota[], corte: number) => ({
  promedio: notas.length ? promedio(notas) : null,
  debajo: pctReprobadas(notas, corte),
  conDificultad: notas.length ? porEstudiante(notas, corte).filter((e) => e.perdidas > 0).length : null,
  graves: notas.length ? porEstudiante(notas, corte).filter((e) => e.perdidas >= 3).length : null,
});

export interface DocenteSeguimiento {
  nombre: string;
  cursos: (CursoSeguimiento & { alertas: string[] })[];
  porRevisar: number;
  promedio: number | null;
  debajo: number | null;
}

/** Los cursos agrupados por docente, primero quien tiene mas cosas por revisar. Son hechos de lo registrado, no una calificacion. */
export function porDocente(cursos: readonly CursoSeguimiento[], hoy: Date): DocenteSeguimiento[] {
  const m = new Map<string, CursoSeguimiento[]>();
  for (const c of cursos) {
    const k = c.docente ?? 'Sin docente';
    m.set(k, [...(m.get(k) ?? []), c]);
  }
  return Array.from(m, ([nombre, lista]) => {
    const conAlertas = lista.map((c) => ({ ...c, alertas: alertasCurso(c, hoy) }));
    const con = lista.reduce((n, c) => n + c.con_nota, 0);
    return {
      nombre,
      cursos: conAlertas,
      porRevisar: conAlertas.filter((c) => c.alertas.length > 0).length,
      promedio: con ? Math.round(lista.reduce((n, c) => n + (c.promedio ?? 0) * c.con_nota, 0) / con) : null,
      debajo: con ? Math.round((100 * lista.reduce((n, c) => n + c.reprobados, 0)) / con) : null,
    };
  }).sort((a, b) => b.porRevisar - a.porRevisar || a.nombre.localeCompare(b.nombre, 'es'));
}
