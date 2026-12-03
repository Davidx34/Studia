import { describe, it, expect } from 'vitest';
import { nextStep, stageSummaries, type ClassCounts } from './classSummary';

const EMPTY: ClassCounts = { materialsReady: 0, materialsFailed: 0, objectives: 0, modules: 0, modulesVisible: 0, questionsApproved: 0, questionsPending: 0, students: 0 };
const FULL: ClassCounts = { materialsReady: 3, materialsFailed: 0, objectives: 2, modules: 6, modulesVisible: 6, questionsApproved: 24, questionsPending: 0, students: 12 };

describe('nextStep', () => {
  it('sigue el recorrido: materiales, objetivos, modulos, revision, preguntas, estudiantes, progreso', () => {
    const slug = (c: Partial<ClassCounts>) => nextStep({ ...FULL, ...c }).slug;
    expect(nextStep(EMPTY).slug).toBe('materials');
    expect(nextStep({ ...EMPTY, materialsReady: 1 }).action).toMatch(/objetivos/);
    expect(nextStep({ ...EMPTY, materialsReady: 1, objectives: 1 }).action).toMatch(/módulos/);
    expect(slug({ questionsPending: 3 })).toBe('review');
    expect(slug({ questionsApproved: 0 })).toBe('objectives');
    expect(slug({ students: 0 })).toBe('students');
    expect(slug({})).toBe('progress');
  });
});

describe('punto de partida', () => {
  it('va primero en una clase sin modulos y solo hasta confirmar los dos documentos', () => {
    expect(nextStep({ ...EMPTY, sourcesConfirmed: 0 }).slug).toBe('partida');
    expect(nextStep({ ...EMPTY, sourcesConfirmed: 1, materialsReady: 2 }).slug).toBe('partida');
    expect(nextStep({ ...EMPTY, sourcesConfirmed: 2 }).slug).toBe('materials');
    expect(nextStep({ ...FULL, sourcesConfirmed: 0 }).slug).toBe('progress');
  });
});

describe('stageSummaries', () => {
  it('una clase completa no tiene avisos', () => {
    const s = stageSummaries(FULL);
    expect(s.map((x) => x.done)).toEqual([true, true, true, true]);
    expect(s.every((x) => !x.warning)).toBe(true);
  });
  it('avisa materiales ilegibles, modulos que el estudiante no ve y preguntas pendientes', () => {
    const [preparar, planear, revisar] = stageSummaries({ ...FULL, materialsFailed: 1, modulesVisible: 4, questionsPending: 1 });
    expect(preparar.warning).toBe('1 material no se pudo leer');
    expect(planear.warning).toBe('2 módulos no aparecen en el mapa del estudiante');
    expect(revisar.warning).toBe('1 pregunta espera tu decisión');
    expect(revisar.done).toBe(false);
  });
  it('avisa los modulos que no llegan a las aprobadas necesarias para dominarlos', () => {
    const revisar = stageSummaries({ ...FULL, modulesShort: 3 })[2];
    expect(revisar.done).toBe(false);
    expect(revisar.warning).toBe('3 módulos no tienen las 5 aprobadas que hacen falta para dominarlo');
  });
  it('modulos que nadie ve no cuentan como planeado', () => {
    expect(stageSummaries({ ...FULL, modulesVisible: 0 })[1].done).toBe(false);
  });
});
