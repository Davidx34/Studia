import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { judgeForServing, verdictPatch, JUDGE_PER_OPEN } from './judgeForServing';

const row = (id: string, review_status = 'pending') => ({ id, review_status });
const verdicts = (entries: Record<string, 'pass' | 'fail' | 'review' | null>) => async () => new Map(Object.entries(entries).map(([id, v]) => [id, v ? { verdict: v, reason: 'motivo' } : null]));
const saveOk = async () => true;

describe('verdictPatch', () => {
  it('aprueba, rechaza (fuera de circulacion) o manda a revision humana', () => {
    expect(verdictPatch({ verdict: 'pass', reason: 'r' }, null, 't')).toMatchObject({ review_status: 'approved', reviewed_by: 'ai_judge' });
    expect(verdictPatch({ verdict: 'fail', reason: 'r' }, null, 't')).toMatchObject({ review_status: 'rejected', is_backup: true });
    expect(verdictPatch({ verdict: 'review', reason: 'r' }, null, 't')).toMatchObject({ review_status: 'human_review' });
  });
  it('con el juez mal calibrado lo aprobado lo confirma el profesor', () => {
    expect(verdictPatch({ verdict: 'pass', reason: 'r' }, { status: 'degraded' }, 't').review_status).toBe('human_review');
  });
});

describe('judgeForServing', () => {
  it('solo juzga lo pendiente y devuelve lo guardado', async () => {
    const judge = vi.fn(verdicts({ a: 'pass', b: 'fail' }));
    const out = await judgeForServing([row('a'), row('b'), row('c', 'approved'), row('d', 'human_review')], { judge, save: saveOk });
    expect(judge.mock.calls.length).toBe(1);
    expect(out.map((r) => r.review_status)).toEqual(['approved', 'rejected', 'approved', 'human_review']);
  });
  it('NUNCA aprueba por omision: sin veredicto, sin guardar o con el juez caido, sigue pendiente', async () => {
    const save = vi.fn(saveOk);
    expect((await judgeForServing([row('a')], { judge: verdicts({ a: null }), save }))[0].review_status).toBe('pending');
    expect(save).not.toHaveBeenCalled();
    expect((await judgeForServing([row('a')], { judge: verdicts({ a: 'pass' }), save: async () => false }))[0].review_status).toBe('pending');
    expect((await judgeForServing([row('a')], { judge: async () => { throw new Error('503'); }, save }))[0].review_status).toBe('pending');
  });
  it('hay un tope por apertura', async () => {
    const judge = vi.fn(async (rows: any[]) => new Map(rows.map((r) => [r.id, null])));
    await judgeForServing(Array.from({ length: 25 }, (_, i) => row(`p${i}`)), { judge, save: saveOk });
    expect(judge.mock.calls[0][0]).toHaveLength(JUDGE_PER_OPEN);
  });
});

describe('cableado', () => {
  const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');
  const route = read('src/app/api/generate-questions/route.ts');
  it('lo generado se juzga antes de servirse y el repaso solo entrega lo que pasa', () => {
    expect(route).toContain('await judgeRows(inserted ?? [], context)');
    expect(route).toContain(".review_status === 'approved';");
    expect(route.indexOf('await judgeRows(inserted')).toBeLessThan(route.lastIndexOf('return respond(ready());'));
  });
  it('con alguna aprobada el estudiante no espera a la IA: el resto va en segundo plano y sin abrir otro intento', () => {
    expect(route).toContain('const background = alreadyApproved.length > 0;');
    expect(route).toContain('runInBackground(work()');
    expect(route).toContain('background ? Promise.resolve(NextResponse.json({ ok: true })) : serveReady(rows)');
  });
  it('la pantalla del estudiante dice que la leccion esta en revision', () => {
    const page = read('src/app/(student)/lesson/[id]/page.tsx');
    expect(page).toContain("waiting?.code === 'awaiting_review'");
    expect(page).toContain('Esta lección está en revisión');
  });
  it('el profesor puede aprobar tambien lo que nadie reviso, y el contador lo incluye', () => {
    for (const f of ['src/app/(teacher)/teacher/classrooms/[id]/review/page.tsx', 'src/app/(teacher)/teacher/classrooms/[id]/layout.tsx', 'src/lib/teacher/attentionLoad.ts']) {
      expect(read(f), f).toContain(".in('review_status', ['human_review', 'pending'])");
    }
  });
});
