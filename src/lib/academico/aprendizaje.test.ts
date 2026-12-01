import { describe, expect, it } from 'vitest';
import { agruparPanorama, proponerNotas, type EstudianteAprendizaje, type FilaPanorama } from './aprendizaje';

const e = (id: string, puntajes: Record<string, number>, vinculado = true): EstudianteAprendizaje => ({ id, nombre: id, vinculado, inscrito: vinculado, puntajes, completados: Object.keys(puntajes).length, ultima: null });

describe('proponerNotas', () => {
  const lista = [e('a', { m1: 80, m2: 60 }), e('b', { m1: 100 }), e('c', {}), e('d', { m1: 90 }, false), e('f', { m1: 0, m2: 0 })];
  it('promedia solo lo que hizo y dice cuanto hizo de lo elegido', () => {
    const r = proponerNotas(lista, ['m1', 'm2'], { sinHacerCuentaCero: false, minima: 1 });
    expect(r.map((x) => [x.id, x.valor, x.hechos])).toEqual([['a', 70, 2], ['b', 100, 1], ['c', null, 0], ['d', null, 1], ['f', 1, 2]]);
  });
  it('con «sin hacer vale 0», lo no hecho baja el promedio', () => {
    const r = proponerNotas(lista, ['m1', 'm2'], { sinHacerCuentaCero: true, minima: 1 });
    expect(r.find((x) => x.id === 'b')?.valor).toBe(50);
    expect(r.find((x) => x.id === 'c')?.valor).toBeNull();
  });
  it('sin modulos elegidos no propone nada, y un no vinculado nunca recibe nota', () => {
    expect(proponerNotas(lista, [], { sinHacerCuentaCero: false, minima: 1 }).every((x) => x.valor === null)).toBe(true);
    expect(proponerNotas(lista, ['m1'], { sinHacerCuentaCero: false, minima: 1 }).find((x) => x.id === 'd')?.valor).toBeNull();
  });
});

describe('agruparPanorama', () => {
  const f = (grado: number, letra: string, vinculados: number, con_datos: number, completado: number | null, promedio: number | null, vinculada = true): FilaPanorama => ({
    asignacion: `${grado}${letra}`, grado, letra, asignatura: 'Mat', vinculada, modulos: 5, ultima_publicacion: `2026-11-0${grado}`, vinculados, con_datos, activos: con_datos, completado, promedio,
  });
  it('suma los cursos del grado y pondera por estudiantes', () => {
    const r = agruparPanorama([f(1, 'A', 10, 10, 50, 80), f(1, 'B', 30, 20, 90, 60), f(2, 'A', 0, 0, null, null, false)]);
    expect(r[0]).toMatchObject({ grado: 1, cursos: 2, vinculados_cursos: 2, estudiantes: 40, con_datos: 30, completado: 80, promedio: 67, ultima: '2026-11-01' });
    expect(r[1]).toMatchObject({ grado: 2, vinculados_cursos: 0, completado: null, promedio: null });
  });
});
