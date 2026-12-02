import { describe, expect, it } from 'vitest';
import { alertasCurso, alertasModulo, resumenSeguimiento, type CursoSeguimiento, type ModuloTraza } from './coordinacion';

const hoy = new Date('2026-12-02T12:00:00Z');
const c = (x: Partial<CursoSeguimiento> = {}): CursoSeguimiento => ({
  asignacion: 'a', grado: 7, letra: 'C', asignatura: 'Mat', area: 'Matemáticas', docente: 'D', estudiantes: 20, actividades: 4, notas: 80, ultima_nota: null,
  clases: 5, ultima_clase: '2026-11-30', promedio: 75, reprobados: 2, con_nota: 20, comunicados: 0, vinculada: false, modulos: 0, ultimo_modulo: null, activos: 0, puntaje_app: null, ...x,
});
const m = (x: Partial<ModuloTraza> = {}): ModuloTraza => ({ id: 'm', titulo: 't', publicado: '2026-11-01', intentaron: 10, completaron: 8, puntaje: 80, intentos: 1.2, aciertos: 80, ...x });

describe('alertasCurso', () => {
  it('un curso al dia no tiene alertas', () => expect(alertasCurso(c(), hoy)).toEqual([]));
  it('señala lo que falta registrar', () => {
    expect(alertasCurso(c({ docente: null, actividades: 0, notas: 0, ultima_clase: null }), hoy)).toEqual(['Sin docente asignado', 'Sin actividades en el periodo', 'Sin asistencia registrada']);
    expect(alertasCurso(c({ notas: 39 }), hoy)).toEqual(['Menos de la mitad de las notas registradas']);
    expect(alertasCurso(c({ ultima_clase: '2026-11-01' }), hoy)[0]).toMatch(/hace 31 días/);
  });
  it('señala resultados bajos y la app sin uso', () => {
    expect(alertasCurso(c({ reprobados: 8 }), hoy)).toEqual(['40 % por debajo de la nota de aprobación']);
    expect(alertasCurso(c({ vinculada: true, modulos: 3, activos: 0 }), hoy)).toEqual(['La clase de la app no tiene actividad en 14 días']);
  });
});

describe('alertasModulo', () => {
  it('sin nadie con cuenta no acusa falta de intentos', () => {
    expect(alertasModulo(m({ intentaron: 0, puntaje: null, intentos: null }), null, 0)).toEqual([]);
    expect(alertasModulo(m({ intentaron: 0 }), null, 5)).toEqual(['Nadie lo ha intentado']);
  });
  it('señala puntaje bajo, muchos intentos y caida de participacion', () => {
    expect(alertasModulo(m({ puntaje: 45, intentos: 3, intentaron: 4 }), m(), 20)).toHaveLength(3);
    expect(alertasModulo(m({ intentaron: 1 }), m({ intentaron: 2 }), 20)).toEqual([]);
  });
});

describe('resumenSeguimiento', () => {
  it('promedia por estudiantes con nota y cuenta cursos con alertas', () => {
    expect(resumenSeguimiento([c({ promedio: 80, con_nota: 30 }), c({ promedio: 60, con_nota: 10, docente: null, vinculada: true })], hoy)).toEqual({ cursos: 2, conAlertas: 1, promedio: 75, vinculados: 1 });
    expect(resumenSeguimiento([], hoy).promedio).toBeNull();
  });
});
