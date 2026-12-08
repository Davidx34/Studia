import { describe, expect, it } from 'vitest';
import { passedExams, unreadyExamNames, unreadyExams } from './examReady';
import { courseProgress } from './progress';
import { buildCourseView } from './studentView';
import { examGate, lessonGate } from './courseGate';
import type { BankRow } from './examBank';
import type { Blueprint } from './types';

const plan: Blueprint = {
  outcomes: [{ id: 'o1', statement: 'uno' }, { id: 'o2', statement: 'dos' }],
  periods: [1, 2].map((n) => ({ id: `p${n}`, order: n, name: `Corte ${n}`, weight: 50, assessesOutcomeIds: [`o${n}`], objectives: [{ id: `ob${n}`, title: 't', outcomeIds: [`o${n}`], modules: [{ id: `m${n}`, title: `Modulo ${n}`, order: 1 }] }] })),
} as unknown as Blueprint;
const q = (id: string, outcome: string, node: string, reviewed_at = '2026-01-10T00:00:00Z', review_status = 'approved') => ({ id, outcome_id: outcome, node_id: node, type: 'true_false', review_status, reviewed_at }) as unknown as BankRow;
// Una evaluacion necesita al menos 5 preguntas aprobadas.
const five = (prefix: string, outcome: string, node: string, at?: string) => [1, 2, 3, 4, 5].map((n) => q(`${prefix}${n}`, outcome, node, at));
const att = (o: Record<string, number[]>) => new Map(Object.entries(o));

describe('evaluaciones sin preparar', () => {
  it('sin preguntas aprobadas no esta lista ni la de cada corte ni la final; con ellas si', () => {
    expect([...unreadyExams(plan, [])].sort()).toEqual(['final', 'p1', 'p2']);
    expect([...unreadyExams(plan, [q('a', 'o1', 'm1', undefined, 'pending')])]).toContain('p1');
    expect([...unreadyExams(plan, five('a', 'o1', 'm1'))].sort()).toEqual(['final', 'p2']);
    expect(unreadyExams(plan, [...five('a', 'o1', 'm1'), ...five('b', 'o2', 'm2')]).size).toBe(0);
    expect(unreadyExamNames(plan, five('a', 'o1', 'm1'))).toEqual(['Corte 2', 'Evaluación final']);
  });

  it('una evaluacion sin preparar no frena: se abre el modulo del corte siguiente y la final sigue cerrada', () => {
    const p = courseProgress(plan, { modules: att({ m1: [100] }), unready: new Set(['p1']) });
    expect(p.availableModules.has('m2')).toBe(true);
    expect(p.next).toMatchObject({ type: 'module', moduleId: 'm2' });
    expect(p.finalExam).toBe('locked');
  });

  it('lista, sigue frenando como siempre', () => {
    const p = courseProgress(plan, { modules: att({ m1: [100] }) });
    expect(p.next).toEqual({ type: 'periodExam', periodId: 'p1' });
    expect(p.availableModules.has('m2')).toBe(false);
  });

  it('con todo hecho y solo evaluaciones sin preparar, se le dice que espera al profesor', () => {
    const p = courseProgress(plan, { modules: att({ m1: [100], m2: [100] }), exams: att({ p2: [100] }), unready: new Set(['p1']) });
    expect(p.next).toEqual({ type: 'waiting', periodId: 'p1' });
    expect(p.finalExam).toBe('locked');
  });

  it('la pantalla y el servidor coinciden: modulo siguiente abierto y evaluacion marcada como no lista', () => {
    const links = [{ nodeId: 'm1', moduleId: 'r1' }, { nodeId: 'm2', moduleId: 'r2' }];
    const unready = new Set(['p1', 'p2', 'final']);
    const view = buildCourseView({ plan, links, moduleAttempts: att({ r1: [100] }), unreadyExams: unready });
    expect(view.periods[0].exam).toMatchObject({ state: 'available', ready: false });
    expect(view.periods[1].modules[0].state).toBe('available');
    const data = { status: 'ok' as const, plan, version: 1, links, realTitles: new Map(), moduleAttempts: att({ r1: [100] }), periodExamAttempts: new Map(), finalExamAttempts: [], scoresAvailable: true, unreadyExams: unready };
    expect(lessonGate(data, 'r2').allowed).toBe(true);
    expect(examGate(data, { kind: 'final' }).allowed).toBe(false);
  });

  it('si el profesor la prepara despues de que ya avanzo, no se le vuelve a cerrar nada', () => {
    const rows = five('a', 'o1', 'm1', '2026-02-01T00:00:00Z');
    expect([...passedExams(plan, rows, new Map([['m2', '2026-01-15T00:00:00Z']]))]).toEqual(['p1']);
    const p = courseProgress(plan, { modules: att({ m1: [100], m2: [40] }), passed: new Set(['p1']) });
    expect(p.availableModules.has('m2')).toBe(true);
    expect(p.availableExams.has('p1')).toBe(true);
    expect(p.next).toMatchObject({ type: 'module', moduleId: 'm2' });
  });

  it('si ya estaba lista cuando empezo el corte siguiente (o no se sabe la fecha), no cuenta como pasada', () => {
    const started = new Map([['m2', '2026-03-01T00:00:00Z']]);
    expect(passedExams(plan, five('a', 'o1', 'm1', '2026-02-01T00:00:00Z'), started).size).toBe(0);
    expect(passedExams(plan, five('a', 'o1', 'm1', ''), started).size).toBe(0);
    expect(passedExams(plan, five('a', 'o1', 'm1'), new Map()).size).toBe(0);
  });

  it('cuenta la fecha en que quedo COMPLETA, no la de las preguntas agregadas despues', () => {
    const rows = [...five('a', 'o1', 'm1', '2026-01-01T00:00:00Z'), ...five('c', 'o1', 'm1', '2026-04-01T00:00:00Z')];
    expect(passedExams(plan, rows, new Map([['m2', '2026-02-01T00:00:00Z']])).size).toBe(0);
  });
});
