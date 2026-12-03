import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { loadClassGrades } from './classGrades';
import { parseBlueprint } from './parse';

// Base falsa: cada tabla devuelve sus filas, aplicando eq/in y range.
function fakeDb(tables: Record<string, any[]>, failing: string[] = []) {
  return {
    from(table: string) {
      let rows = tables[table] ?? [];
      let span: [number, number] | null = null;
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => ((rows = rows.filter((r) => !(c in r) || r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((rows = rows.filter((r) => v.includes(r[c]))), q),
        range: (a: number, b: number) => ((span = [a, b]), q),
        then: (ok: (x: unknown) => unknown) => ok(failing.includes(table) ? { data: null, error: { message: 'x' } } : { data: span ? rows.slice(span[0], span[1] + 1) : rows, error: null }),
      };
      return q;
    },
  };
}

const doc = {
  version: 1,
  outcomes: [{ id: 'r1', statement: 'Resultado' }],
  periods: [{ id: 'p1', name: 'Corte 1', order: 1, weight: 100, assessesOutcomeIds: ['r1'], objectives: [{ id: 'o1', title: 'Objetivo', outcomeIds: ['r1'], modules: [{ id: 'n1', title: 'Modulo 1', order: 1 }] }] }],
};
const base = {
  course_blueprints: [{ id: 'b1', doc }],
  blueprint_module_links: [{ node_id: 'n1', content_module_id: 'm1' }],
  content_modules: [{ id: 'm1', is_active: true }],
  exam_attempts: [
    { student_id: 's1', kind: 'period', period_id: 'p1', score_percent: '80' },
    { student_id: 's1', kind: 'period', period_id: 'p1', score_percent: 100 },
    { student_id: 's1', kind: 'final', period_id: null, score_percent: 100 },
    { student_id: 's1', kind: 'final', period_id: null, score_percent: null },
  ],
};
const admin = fakeDb({ lesson_attempts: [{ student_id: 's1', module_id: 'm1', score_percent: 100 }] });
const load = (db: any, a: any = admin) => loadClassGrades({ db, admin: a, classroomId: 'c1', studentIds: ['s1', 's2'] });

describe('notas de la clase para el profesor', () => {
  it('el plan de prueba es valido', () => {
    expect(parseBlueprint(doc).ok).toBe(true);
  });

  it('calcula nota, evaluaciones e intentos por estudiante, sin mezclar entre ellos', async () => {
    const r = await load(fakeDb(base));
    if (r.status !== 'ok') throw new Error(r.status);
    expect(r.periodNames).toEqual(['Corte 1']);
    expect(r.rows[0]).toMatchObject({ studentId: 's1', mastered: 1, modules: 1, periods: [{ score: 90, attempts: 2 }], final: { score: 100, attempts: 1 } });
    expect(r.rows[0].grade).not.toBeNull();
    expect(r.rows[1]).toMatchObject({ studentId: 's2', grade: null, mastered: 0, periods: [{ score: null, attempts: 0 }], final: { score: null, attempts: 0 } });
  });

  it('sin plan publicado lo dice; si falla una lectura no muestra notas incompletas', async () => {
    expect((await load(fakeDb({ ...base, course_blueprints: [] }))).status).toBe('noPlan');
    expect((await load(fakeDb(base, ['exam_attempts']))).status).toBe('unavailable');
    expect((await load(fakeDb(base), fakeDb({}, ['lesson_attempts']))).status).toBe('unavailable');
    expect((await load(fakeDb(base), null)).status).toBe('unavailable');
  });

  it('la accion comprueba que la clase es del profesor antes de usar la llave de servicio', () => {
    const src = fs.readFileSync(path.join(process.cwd(), 'src/lib/actions/class-grades.ts'), 'utf8');
    const owner = src.indexOf(".eq('teacher_id', user.id)");
    expect(owner).toBeGreaterThan(-1);
    expect(owner).toBeLessThan(src.indexOf('createAdminSupabase()'));
  });
});
