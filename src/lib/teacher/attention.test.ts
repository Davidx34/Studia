import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { buildAlerts, buildClassReport, isDemoClass, ACTIVITY_DAYS, type AttemptIn, type ClassInput } from './attention';

const NOW = new Date('2026-12-01T12:00:00Z');
const at = (daysAgo: number) => new Date(NOW.getTime() - daysAgo * 86_400_000).toISOString();
const answer = (student: string, question: string, ok: boolean, days = 1, module = 'm1'): AttemptIn => ({ student_id: student, module_id: module, question_id: question, was_correct: ok, attempted_at: at(days) });

const students = ['a', 'b', 'c', 'd'].map((id) => ({ id, name: id.toUpperCase() }));
const base: ClassInput = { id: 'c1', name: 'Biología', students, modules: [{ id: 'm1', title: 'Células' }], attempts: [], progressSeen: [], pendingReview: 0, failedMaterials: 0 };
// 3 estudiantes x 4 preguntas = 12 respuestas; las dos primeras preguntas, mal.
const hard = ['a', 'b', 'c'].flatMap((s) => ['q1', 'q2', 'q3', 'q4'].map((q) => answer(s, q, q === 'q3' || q === 'q4')));

describe('temas que se fallan', () => {
  it('avisa con el porcentaje, las cifras y las preguntas mas falladas', () => {
    const r = buildClassReport({ ...base, attempts: hard }, NOW);
    expect(r.topics[0]).toMatchObject({ answers: 12, wrong: 6, errorPct: 50, students: 3, weak: true });
    expect(r.topics[0].hardest.map((q) => q.questionId).sort()).toEqual(['q1', 'q2']);
    const alert = buildAlerts([r], new Map([['q1', '¿Qué es una célula?']])).find((a) => a.kind === 'topic')!;
    expect(alert.evidence).toBe('50 % de error: 6 de 12 respuestas mal, de 3 estudiantes.');
    expect(alert.items.map((i) => i.label)).toContain('¿Qué es una célula?');
  });
  it('cuenta la ULTIMA respuesta: lo que ya corrigieron no se avisa', () => {
    const fixed = ['a', 'b', 'c'].flatMap((s) => ['q1', 'q2'].map((q) => answer(s, q, true, 0)));
    expect(buildClassReport({ ...base, attempts: [...hard, ...fixed] }, NOW).topics[0]).toMatchObject({ wrong: 0, weak: false });
  });
  it('con pocas respuestas o pocos estudiantes no avisa', () => {
    const few = ['a', 'b'].flatMap((s) => ['q1', 'q2', 'q3', 'q4', 'q5', 'q6'].map((q) => answer(s, q, false)));
    expect(buildClassReport({ ...base, attempts: few }, NOW).topics[0].weak).toBe(false);
    expect(buildClassReport({ ...base, attempts: hard.slice(0, 8) }, NOW).topics[0].weak).toBe(false);
  });
  it('ignora a quien no esta inscrito y los modulos que no ve el estudiante', () => {
    const r = buildClassReport({ ...base, attempts: [answer('z', 'q1', false), answer('a', 'q1', false, 1, 'oculto')] }, NOW);
    expect(r.topics).toEqual([]);
    expect(r.answers).toBe(0);
    expect(r.accuracyPct).toBeNull();
  });
});

describe('personas', () => {
  it('inactivos: 7 dias o mas, o nunca; el progreso tambien cuenta como actividad', () => {
    const r = buildClassReport({ ...base, attempts: [answer('a', 'q1', true, 2), answer('b', 'q1', true, 9)], progressSeen: [{ student_id: 'c', at: at(1) }] }, NOW);
    expect(r.inactive).toEqual([
      { id: 'd', name: 'D', detail: 'sin actividad en esta clase' },
      { id: 'b', name: 'B', detail: 'hace 9 días' },
    ]);
    expect(r.activeStudents).toBe(2);
  });
  it('necesita apoyo quien acierta menos del 60 % con respuestas suficientes', () => {
    const low = Array.from({ length: 8 }, (_, i) => answer('a', `q${i}`, i < 3));
    const few = Array.from({ length: 4 }, (_, i) => answer('b', `q${i}`, false));
    expect(buildClassReport({ ...base, attempts: [...low, ...few] }, NOW).struggling).toEqual([{ id: 'a', name: 'A', detail: 'acierta 3 de 8' }]);
  });
});

describe('avisos y actividad', () => {
  it('ordena: revisar, temas, apoyo, inactivos, materiales', () => {
    const low = Array.from({ length: 8 }, (_, i) => answer('a', `x${i}`, false));
    const r = buildClassReport({ ...base, attempts: [...hard, ...low], pendingReview: 2, failedMaterials: 1 }, NOW);
    const alerts = buildAlerts([r]);
    expect(alerts.map((a) => a.kind)).toEqual(['review', 'topic', 'struggling', 'inactive', 'material']);
    expect(alerts[0].href).toBe('/teacher/classrooms/c1/review');
  });
  it('una clase sin estudiantes ni pendientes no genera avisos', () => {
    expect(buildAlerts([buildClassReport({ ...base, students: [] }, NOW)])).toEqual([]);
  });
  it('actividad de los ultimos dias, del mas viejo al de hoy', () => {
    const r = buildClassReport({ ...base, attempts: [answer('a', 'q1', true, 0), answer('a', 'q2', true, 0), answer('a', 'q3', true, 40)] }, NOW);
    expect(r.activity).toHaveLength(ACTIVITY_DAYS);
    expect(r.activity[ACTIVITY_DAYS - 1]).toEqual({ day: '2026-12-01', answers: 2 });
    expect(r.activity.reduce((s, a) => s + a.answers, 0)).toBe(2);
  });
});

describe('clases de ejemplo', () => {
  it('se reconocen por la marca al inicio del nombre', () => {
    expect(isDemoClass('[DEMO] Ciencias')).toBe(true);
    expect(isDemoClass('[CARGA] Pruebas')).toBe(true);
    expect(isDemoClass('Demografía [DEMO]')).toBe(false);
    expect(isDemoClass('5to grado')).toBe(false);
  });
  it('el panel no las suma con las reales y lee con la sesion del profesor', () => {
    const page = fs.readFileSync(path.join(process.cwd(), 'src/app/(teacher)/teacher/dashboard/page.tsx'), 'utf8');
    expect(page).toContain('const scope = selected ? [selected] : real.length ? real : classes;');
    expect(page).toContain(".eq('teacher_id', user.id)");
    expect(page).not.toMatch(/createAdminSupabase|SERVICE_ROLE/);
  });
});
