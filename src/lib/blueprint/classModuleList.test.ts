import { describe, expect, it } from 'vitest';
import { classModuleList } from './classModuleList';
import { buildCourseView } from './studentView';
import type { Blueprint } from './types';

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const plan: Blueprint = {
  version: 1,
  outcomes: [{ id: 'r', statement: 'x' }],
  periods: [{ id: 'p1', name: 'Corte 1', order: 1, weight: 100, assessesOutcomeIds: ['r'], objectives: [{ id: 'o', title: 'Obj', outcomeIds: ['r'], modules: [{ id: 'a', title: 'A', order: 1 }, { id: 'b', title: 'B', order: 2 }] }] }],
};
// El mapa ordena 1, 2; el plan al reves: primero el 2.
const modules = [{ id: id(1), title: 'Uno', prerequisites: [] }, { id: id(2), title: 'Tarjeta dos', prerequisites: [id(1)] }, { id: id(3), title: 'Tres', prerequisites: [id(1)] }];
const links = [{ nodeId: 'a', moduleId: id(2) }, { nodeId: 'b', moduleId: id(1) }];
const view = (attempts: Record<string, number[]> = {}) => buildCourseView({ plan, links, moduleAttempts: new Map(Object.entries(attempts)) });
const short = (r: ReturnType<typeof classModuleList<(typeof modules)[number]>>) => r.map((x) => [x.module.id.slice(-1), x.locked, x.completed]);

describe('modulos de la pantalla de la clase', () => {
  it('con plan publicado manda el orden y el candado del plan; lo no enlazado va al final con sus prerrequisitos', () => {
    const r = classModuleList({ modules, progress: new Map(), plan: { view: view(), scoresAvailable: true } });
    expect(short(r)).toEqual([['2', false, false], ['1', true, false], ['3', true, false]]);
    expect(r[1].lockHint).toContain('Sigue: «Tarjeta dos»');
  });

  it('al dominar el primero del plan se abre el siguiente', () => {
    const r = classModuleList({ modules, progress: new Map(), plan: { view: view({ [id(2)]: [100] }), scoresAvailable: true } });
    expect(short(r).slice(0, 2)).toEqual([['2', false, true], ['1', false, false]]);
  });

  it('si no se pudieron leer los intentos no bloquea lo del plan', () => {
    const r = classModuleList({ modules, progress: new Map(), plan: { view: view(), scoresAvailable: false } });
    expect(r.slice(0, 2).every((x) => !x.locked)).toBe(true);
  });

  it('sin plan sigue como antes: orden del mapa y el anterior dominado', () => {
    const r = classModuleList({ modules, progress: new Map([[id(1), { status: 'completed', best_score: 100 }]]), plan: null });
    expect(short(r)).toEqual([['1', false, true], ['2', false, false], ['3', true, false]]);
  });
});
