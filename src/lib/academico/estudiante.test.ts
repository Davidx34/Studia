import { describe, expect, it } from 'vitest';
import { cuadroHorario, indiceNivel, materiasEnRiesgo, periodoActual, promedioPeriodo, tendencia, type MateriaE } from './estudiante';

const m = (asignatura: string, ...valores: number[]): MateriaE => ({
  asignatura, docente: null, actividades: [],
  periodos: valores.map((valor, i) => ({ numero: i + 1, cerrado: i === 0, valor, nivel: null, aprobada: valor >= 60 })),
});

describe('estudiante', () => {
  const materias = [m('Mat', 47, 54), m('Len', 88, 90), m('Art', 70)];
  it('el periodo actual es el primero abierto, o el ultimo si todos estan cerrados', () => {
    expect(periodoActual([{ numero: 1, nombre: 'P1', cerrado: true }, { numero: 2, nombre: 'P2', cerrado: false }, { numero: 3, nombre: 'P3', cerrado: false }])).toBe(2);
    expect(periodoActual([{ numero: 1, nombre: 'P1', cerrado: true }, { numero: 2, nombre: 'P2', cerrado: true }])).toBe(2);
    expect(periodoActual([])).toBeNull();
  });
  it('promedia el periodo solo con las materias que ya tienen nota', () => {
    expect(promedioPeriodo(materias, 1)).toBe(68);
    expect(promedioPeriodo(materias, 2)).toBe(72);
    expect(promedioPeriodo(materias, 4)).toBeNull();
  });
  it('lista las materias en riesgo de la mas baja a la mas alta', () => {
    expect(materiasEnRiesgo([m('A', 55), m('B', 40), m('C', 80)], 1, 60)).toEqual([{ asignatura: 'B', valor: 40 }, { asignatura: 'A', valor: 55 }]);
    expect(materiasEnRiesgo(materias, 3, 60)).toEqual([]);
  });
  it('ubica el nivel segun el umbral y sin niveles devuelve -1', () => {
    const n = [{ nombre: 'Bajo', sigla: 'B', desde: 1 }, { nombre: 'Basico', sigla: 'Bs', desde: 60 }, { nombre: 'Alto', sigla: 'A', desde: 80 }, { nombre: 'Superior', sigla: 'S', desde: 95 }];
    expect([indiceNivel(n, 59), indiceNivel(n, 60), indiceNivel(n, 94), indiceNivel(n, 100)]).toEqual([0, 1, 2, 3]);
    expect(indiceNivel([], 80)).toBe(-1);
  });
  it('la tendencia compara los dos ultimos periodos con nota', () => {
    expect(tendencia(m('Mat', 47, 54))).toBe(7);
    expect(tendencia(m('Art', 70))).toBeNull();
  });
  it('arma el cuadro de horario por hora y dia', () => {
    const c = cuadroHorario([{ dia: 1, hora: 1, asignatura: 'Mat' }, { dia: 2, hora: 2, asignatura: 'Len' }]);
    expect(c.horas).toEqual([1, 2]);
    expect(c.dias).toEqual([1, 2]);
    expect([c.celda(1, 1), c.celda(1, 2), c.celda(2, 2)]).toEqual(['Mat', '', 'Len']);
  });
});
