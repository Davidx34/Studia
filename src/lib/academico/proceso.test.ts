import { describe, expect, it } from 'vitest';
import { acciones, leerEstudiante, resumirTemas, type DatosProceso, type Tema } from './proceso';

const e = (nombre: string, temas: Record<string, Tema>, dias = 6): DatosProceso['estudiantes'][number] => ({ id: nombre, nombre, vinculado: true, temas, semanas: { '0': [20, dias] }, ultima: null });

describe('lectura del proceso', () => {
  it('no juzga con pocas respuestas', () => {
    expect(leerEstudiante(e('a', { x: [4, 4, 4, 0] }), 90, 60)).toMatchObject({ dominio: null, cruce: 'sin_evidencia', perfil: 'sin_evidencia' });
  });

  it('cruza la nota con lo que domina', () => {
    expect(leerEstudiante(e('a', { x: [10, 4, 4, 0] }), 80, 60).cruce).toBe('nota_sin_dominio');
    expect(leerEstudiante(e('b', { x: [10, 8, 9, 0] }), 50, 60).cruce).toBe('dominio_sin_nota');
    expect(leerEstudiante(e('c', { x: [10, 3, 4, 0] }), 40, 60).cruce).toBe('ambos_bajos');
    expect(leerEstudiante(e('d', { x: [10, 8, 8, 0] }), 82, 60).cruce).toBe('coincide');
  });

  it('distingue como aprende cada quien', () => {
    expect(leerEstudiante(e('a', { x: [10, 5, 9, 0] }), 70, 60)).toMatchObject({ perfil: 'persevera', mejora: 40 });
    expect(leerEstudiante(e('b', { x: [10, 3, 5, 3] }), 70, 60).perfil).toBe('se_atasca');
    expect(leerEstudiante(e('c', { x: [10, 8, 8, 0] }, 1), 70, 60).perfil).toBe('poco_constante');
    expect(leerEstudiante(e('d', { x: [10, 9, 9, 0] }), 90, 60).perfil).toBe('solido');
  });

  it('propone reforzar el tema mas flojo con nombres', () => {
    const d: DatosProceso = { temas: { x: { nombre: 'Fracciones', modulo: null } }, estudiantes: [e('a', { x: [10, 2, 3, 0] }), e('b', { x: [10, 4, 5, 0] }), e('c', { x: [10, 9, 9, 0] })], preguntas: [] };
    const temas = resumirTemas(d, 60);
    expect(temas[0]).toMatchObject({ nombre: 'Fracciones', porReforzar: ['a', 'b'] });
    expect(acciones(d.estudiantes.map((x) => leerEstudiante(x, null, 60)), temas, [], 60)[0]).toMatchObject({ titulo: 'Reforzar «Fracciones»', quienes: ['a', 'b'] });
  });
});
