import { describe, expect, it } from 'vitest';
import { horasPorDocente, tablaDeNotas } from './colegio';

describe('ficha y carga', () => {
  it('arma la tabla de notas por asignatura y periodo', () => {
    const t = tablaDeNotas([
      { periodo: 2, asignatura: 'Mat', valor: 70 },
      { periodo: 1, asignatura: 'Mat', valor: 60 },
      { periodo: 1, asignatura: 'Ing', valor: 80 },
    ]);
    expect(t.periodos).toEqual([1, 2]);
    expect(t.filas).toEqual([{ asignatura: 'Mat', valores: { 1: 60, 2: 70 } }, { asignatura: 'Ing', valores: { 1: 80 } }]);
  });
  it('suma las horas de cada docente y no cuenta cursos sin docente', () => {
    const a = (id: string, docente: string | null) => ({ id, docente, grupo: 'g', grado: 1, letra: 'A', asignatura: 'x', docente_nombre: null });
    const horas = horasPorDocente({ asignaciones: [a('1', 'd'), a('2', 'd'), a('3', null)], horario: [['g', 1, 1, '1'], ['g', 1, 2, '2'], ['g', 1, 3, '3']] });
    expect(Array.from(horas)).toEqual([['d', 2]]);
  });
});
