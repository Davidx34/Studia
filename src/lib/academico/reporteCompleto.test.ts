import { describe, expect, it } from 'vitest';
import { acumulado, matriz, perdidasPorGrupo, plantillasDelColegio, sumarAsistencia } from './reporteCompleto';
import type { Nota } from './reporteGrafico';

const n = (estudiante: string, asignatura: string, v: number, curso = '6A'): Nota => ({ estudiante, nombre: estudiante, grado: 6, curso, asignatura, n: v });
const notas = [n('ana', 'Mat', 90), n('ana', 'Len', 70), n('beto', 'Mat', 80), n('beto', 'Len', 80), n('caro', 'Mat', 40), n('caro', 'Len', 50), n('dani', 'Mat', 20, '6B')];

describe('reportes detallados', () => {
  it('pone el puesto dentro del curso y comparte los empates', () => {
    expect(matriz(notas, 60).map((f) => [f.nombre, f.puesto, f.perdidas])).toEqual([['ana', 1, 0], ['beto', 1, 0], ['caro', 3, 2], ['dani', 1, 1]]);
  });

  it('cuenta quienes pierden 0, 1, 2 o 3 o mas', () => {
    expect(perdidasPorGrupo(notas, 60, (x) => x.curso)).toEqual([{ clave: '6A', cuentas: [2, 0, 1, 0], total: 3 }, { clave: '6B', cuentas: [0, 1, 0, 0], total: 1 }]);
  });

  it('acumula cada asignatura por periodo', () => {
    const r = acumulado([{ etiqueta: 'P1', notas: [n('ana', 'Mat', 50)] }, { etiqueta: 'P2', notas: [n('ana', 'Mat', 70), n('ana', 'Len', 80)] }]);
    expect(r).toEqual([{ asignatura: 'Mat', valores: [50, 70], promedio: 60 }, { asignatura: 'Len', valores: [null, 80], promedio: 80 }]);
  });

  it('suma la asistencia y calcula el porcentaje sin faltas ni evasiones', () => {
    const f = { estudiante: 'ana', nombre: 'ana', grado: 6, letra: 'A', asignatura: 'Mat', clases: 10, faltas: 1, retardos: 2, evasiones: 1, justificadas: 1 };
    expect(sumarAsistencia([f, { ...f, asignatura: 'Len' }], (x) => x.estudiante)[0]).toMatchObject({ clases: 20, faltas: 2, asistencia: 80 });
  });

  it('de una plantilla del colegio solo acepta bloques conocidos', () => {
    const filas = [{ id: '1', nombre: 'Cierre', definicion: { bloques: ['areas', 'inventado'] }, puede_borrar: false }, { id: '2', nombre: 'Mala', definicion: { bloques: [] }, puede_borrar: true }];
    expect(plantillasDelColegio(filas)).toEqual([expect.objectContaining({ id: '1', nombre: 'Cierre', detalle: 'Del colegio', bloques: ['areas'], puedeBorrar: false })]);
  });
});
