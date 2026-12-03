import { judgeExcluding } from '@/lib/blueprint/examJudgeModel';
import { describe, expect, it, vi } from 'vitest';
import { budgetFor, creationCaller, logGeneration, modelLabels } from './creation';

const CHAIN = [
  { provider: 'gemini', model: 'gemini-3.5-flash' },
  { provider: 'cohere', model: 'aya' },
];

describe('budgetFor', () => {
  it('con plazo de sobra espera mucho y reintenta; apurado, una sola vez', () => {
    expect(budgetFor(270_000)).toEqual({ timeoutMs: 90_000, tries: 2 });
    expect(budgetFor(150_000)).toEqual({ timeoutMs: 75_000, tries: 1 });
    expect(budgetFor(-5)).toEqual({ timeoutMs: 15_000, tries: 1 });
  });
});

describe('creationCaller', () => {
  it('da mas intentos solo al preferido y anota quien respondio', async () => {
    const route = vi.fn(async (o: any) => {
      expect([o.attemptsPerCandidate(CHAIN[0]), o.attemptsPerCandidate(CHAIN[1])]).toEqual([2, 1]);
      return { ok: true, value: 'x', provider: 'cohere', model: 'aya', attempts: [] };
    });
    const c = creationCaller({ deadlineMs: 270_000, chain: () => CHAIN, route: route as any });
    expect(await c.call('p')).toBe('x');
    expect(c.served).toEqual([{ provider: 'cohere', model: 'aya', fallback: true }]);
    expect(c.providers()).toEqual(['cohere']);
    expect(modelLabels(c.served)).toEqual(['aya (respaldo)']);
  });
  it('sin respuesta no anota nada', async () => {
    const c = creationCaller({ deadlineMs: 1000, chain: () => CHAIN, route: (async () => ({ ok: false, reason: 'exhausted', attempts: [] })) as any });
    expect(await c.call('p')).toBeNull();
    expect(c.served).toEqual([]);
  });
});

describe('logGeneration', () => {
  it('no estorba si la tabla no existe', async () => {
    const db = { from: () => ({ insert: async () => ({ error: { message: 'no existe' } }) }) };
    await expect(logGeneration(db, { task: 'exam_questions' }, [{ provider: 'gemini', model: 'm', fallback: false }])).resolves.toBeUndefined();
    await expect(logGeneration(null, { task: 'exam_questions' }, [{ provider: 'gemini', model: 'm', fallback: false }])).resolves.toBeUndefined();
  });
});

describe('el juez excluye a quien escribio', () => {
  it('excluye cohere y los proveedores que generaron, leidos al momento de juzgar', async () => {
    vi.stubEnv('GROQ_API_KEY', 'k');
    vi.stubEnv('GEMINI_API_KEY', 'k');
    const writers: string[] = [];
    const route = vi.fn(async () => ({ ok: true, value: 'v', provider: 'groq', model: 'm', attempts: [] }));
    const judge = judgeExcluding(() => writers, route as any);
    writers.push('gemini');
    expect(await judge('p')).toBe('v');
    expect((route.mock.calls[0] as any[])[0].exclude).toEqual(['cohere', 'gemini']);
    vi.unstubAllEnvs();
  });
});
