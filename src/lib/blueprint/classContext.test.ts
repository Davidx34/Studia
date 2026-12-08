import { describe, expect, it } from 'vitest';
import { loadClassContext } from './classContext';

// Base de mentira: cada tabla devuelve sus filas; una tabla puede fallar. Registra los filtros usados.
function fakeDb(tables: Record<string, unknown[] | 'error'>) {
  const calls: { table: string; filters: string[] }[] = [];
  const db = {
    from(table: string) {
      const c = { table, filters: [] as string[] };
      calls.push(c);
      const chain: any = {
        select: () => chain,
        eq: (k: string, v: unknown) => (c.filters.push(`${k}=${v}`), chain),
        neq: (k: string, v: unknown) => (c.filters.push(`${k}!=${v}`), chain),
        not: (k: string) => (c.filters.push(`${k} not null`), chain),
        order: () => chain,
        then: (ok: (v: unknown) => unknown) => ok(tables[table] === 'error' ? { data: null, error: { message: 'x' } } : { data: tables[table] ?? [], error: null }),
      };
      return chain;
    },
  };
  return { db, calls };
}

const guide = { kind: 'guide', topics: [{ title: 'Semana 1', detail: '', quote: '' }, { title: 'Semana 1', detail: '', quote: '' }, { title: 'Semana 2', detail: '', quote: '' }], weeks: 3, classesPerWeek: 2, warnings: [], models: [] };
const exam = { kind: 'final_exam', items: [{ statement: 'P1', type: 'true_false', topic: 'infiltracion', answer: 'Falso', quote: '' }, { statement: 'P2 sin tema', type: 'open', topic: '', answer: null, quote: '' }], warnings: [], models: [] };

describe('loadClassContext', () => {
  it('reune temas del material, guia, examen y modulos reales, sin repetidos', async () => {
    const { db } = fakeDb({
      teaching_materials: [{ topics_detected: ['ciclo del agua', 'estados'] }, { topics_detected: ['estados', 7, null] }],
      content_modules: [{ id: 'a', title: ' Estados ' }, { id: 'b', title: null }, { id: 'c', title: 'Ciclo' }],
      course_sources: [{ kind: 'guide', analysis: guide }, { kind: 'final_exam', analysis: exam }],
    });
    const ctx = await loadClassContext(db, 'cls');
    expect(ctx.topics).toEqual(['ciclo del agua', 'estados']);
    expect(ctx.modules).toEqual([{ id: 'a', title: 'Estados' }, { id: 'c', title: 'Ciclo' }]);
    expect(ctx.guideTopics).toEqual(['Semana 1', 'Semana 2']);
    expect(ctx.examTopics).toEqual(['infiltracion', 'P2 sin tema']);
  });

  it('filtra siempre por la clase y solo materiales procesados, modulos activos y fuentes confirmadas', async () => {
    const { db, calls } = fakeDb({});
    await loadClassContext(db, 'cls');
    const by = (t: string) => calls.find((c) => c.table === t)!.filters;
    expect(by('teaching_materials')).toEqual(['classroom_id=cls', 'processing_status=completed']);
    expect(by('content_modules')).toEqual(['classroom_id=cls', 'is_active!=false']);
    expect(by('course_sources')).toEqual(['classroom_id=cls', 'confirmed_at not null']);
  });

  it('una parte que falla queda vacia y no rompe las demas', async () => {
    const { db } = fakeDb({ teaching_materials: 'error', content_modules: [{ id: 'a', title: 'Estados' }], course_sources: 'error' });
    const ctx = await loadClassContext(db, 'cls');
    expect(ctx.topics).toEqual([]);
    expect(ctx.guideTopics).toEqual([]);
    expect(ctx.modules).toEqual([{ id: 'a', title: 'Estados' }]);
  });

  it('una fuente mal formada se ignora', async () => {
    const { db } = fakeDb({ course_sources: [{ kind: 'guide', analysis: { kind: 'guide', topics: [] } }, { kind: 'final_exam', analysis: 'x' }] });
    const ctx = await loadClassContext(db, 'cls');
    expect(ctx.guideTopics).toEqual([]);
    expect(ctx.examTopics).toEqual([]);
  });

  it('el servidor carga el contexto con la llave de servicio y lo pasa al generador', () => {
    const route = require('node:fs').readFileSync('src/app/api/blueprint/route.ts', 'utf8');
    expect(route).toMatch(/generateBlueprint\(checked\.brief, callStudyModel, await loadClassContext\(admin, classroomId\)\)/);
    expect(route).toContain('links: g.links');
  });
});
