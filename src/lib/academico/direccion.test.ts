import { describe, expect, it } from 'vitest';
import { acompanar, decisiones, leerFilas, resumir, type DatosDireccion } from './direccion';

const curso = (asignatura: string) => ({ grado: 6, letra: 'A', asignatura, area: asignatura, vinculada: true });
const datos: DatosDireccion = {
  cursos: [curso('Matemáticas'), curso('Lengua')],
  estudiantes: ['Uno', 'Dos'],
  filas: [
    [0, 0, 10, 3, 4, 0, 6, 40],
    [1, 0, 10, 3, 3, 0, 6, 45],
    [0, 1, 10, 9, 9, 0, 6, 90],
    [1, 1, 0, 0, 0, 0, 0, null],
  ],
  temas: [{ grado: 6, asignatura: 'Matemáticas', area: 'Matemáticas', nombre: 'Fracciones', estudiantes: 10, inicial: 30, dominio: 40, bajo: 8 }],
  semanas: {},
};

describe('proceso desde dirección', () => {
  const filas = leerFilas(datos, 60);

  it('resume participación y dominio sin contar a quien no practicó', () => {
    expect(resumir(filas)).toMatchObject({ filas: 4, con: 3, participacion: 75, dominio: 53 });
  });

  it('encuentra a quien tiene dificultad en varias asignaturas', () => {
    expect(acompanar(filas)).toEqual([{ nombre: 'Uno', curso: '6.º A', materias: ['Lengua', 'Matemáticas'] }]);
  });

  it('propone decisiones con evidencia', () => {
    const t = decisiones(filas, datos.temas).map((d) => d.titulo);
    expect(t[0]).toContain('varias asignaturas');
    expect(t).toContain('Apoyar «Fracciones» en 6.º');
  });
});
