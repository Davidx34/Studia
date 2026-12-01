import { describe, expect, it } from 'vitest';
import { calcular, type EstudianteConsolidado } from './consolidado';

const e = (id: string, notas: Record<string, number>): EstudianteConsolidado => ({ id, nombre: id, grado: 1, letra: 'A', notas });

describe('consolidado', () => {
  const filas = calcular([e('a', { Mat: 80, Ing: 90 }), e('b', { Mat: 50, Ing: 100 }), e('c', { Mat: 85, Ing: 85 }), e('d', {}), e('f', { Mat: 59 })], 60);
  const de = (id: string) => filas.find((f) => f.id === id)!;

  it('promedia y cuenta las perdidas', () => {
    expect(de('b')).toMatchObject({ promedio: 75, perdidas: ['Mat'] });
    expect(de('f')).toMatchObject({ promedio: 59, perdidas: ['Mat'] });
  });
  it('comparte puesto en empate y salta el siguiente', () => {
    expect([de('a').puesto, de('c').puesto, de('b').puesto, de('f').puesto]).toEqual([1, 1, 3, 4]);
  });
  it('sin notas no hay promedio ni puesto', () => {
    expect(de('d')).toMatchObject({ promedio: null, puesto: null, perdidas: [] });
  });
  it('conserva el orden en que llegaron', () => {
    expect(filas.map((f) => f.id)).toEqual(['a', 'b', 'c', 'd', 'f']);
  });
});
