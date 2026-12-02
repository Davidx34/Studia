import { describe, expect, it } from 'vitest';
import { destinoPorPerfil, destinoUnico, esSoloAcudiente, opcionesIngreso, type MisRoles } from './roles';

const m = (perfil: MisRoles['perfil'], ...roles: MisRoles['roles'][number]['rol'][]): MisRoles => ({ perfil, nombre: 'X', roles: roles.map((rol) => ({ rol, institucion: 'i', colegio: 'Colegio A' })) });

describe('opcionesIngreso', () => {
  it('un estudiante sin colegio entra a la plataforma de aprendizaje', () => {
    expect(opcionesIngreso(m('student')).map((o) => o.href)).toEqual(['/dashboard']);
    expect(destinoUnico(m('student'))).toBe('/dashboard');
  });
  it('un acudiente puro solo ve el portal de familias', () => {
    const a = m('student', 'acudiente');
    expect(esSoloAcudiente(a)).toBe(true);
    expect(opcionesIngreso(a).map((o) => o.href)).toEqual(['/familia']);
    expect(destinoUnico(a)).toBe('/familia');
  });
  it('un docente con rol en el colegio elige entre control academico y aprendizaje', () => {
    const d = m('teacher', 'docente');
    expect(opcionesIngreso(d).map((o) => o.href)).toEqual(['/academico', '/teacher/dashboard']);
    expect(destinoUnico(d)).toBeNull();
  });
  it('varios roles del mismo colegio se agrupan en una sola entrada de control academico', () => {
    const c = opcionesIngreso(m('student', 'coordinador', 'orientador')).find((o) => o.clave === 'academico');
    expect(c?.detalle).toBe('Colegio A: Coordinador, Orientador');
  });
  it('un docente que tambien es acudiente ve las tres entradas', () => {
    expect(opcionesIngreso(m('teacher', 'docente', 'acudiente')).map((o) => o.clave)).toEqual(['academico', 'familia', 'aprendizaje_docente']);
  });
  it('un acudiente que ademas es estudiante conserva la plataforma de estudiante', () => {
    const e = m('student', 'acudiente', 'estudiante');
    expect(esSoloAcudiente(e)).toBe(false);
    expect(opcionesIngreso(e).map((o) => o.clave)).toEqual(['familia', 'estudiante_academico', 'aprendizaje_estudiante']);
  });
  it('un estudiante con ficha del colegio elige entre su portal del colegio y el aprendizaje', () => {
    expect(opcionesIngreso(m('student', 'estudiante')).map((o) => o.href)).toEqual(['/estudiante', '/dashboard']);
  });
  it('sin perfil ni roles no hay entradas', () => {
    expect(opcionesIngreso({ perfil: null, nombre: null, roles: [] })).toEqual([]);
  });
});

describe('destinoPorPerfil', () => {
  it('es el de siempre', () => {
    expect(destinoPorPerfil('teacher')).toBe('/teacher/dashboard');
    expect(destinoPorPerfil('student')).toBe('/dashboard');
    expect(destinoPorPerfil(undefined)).toBe('/dashboard');
  });
});
