import { afterEach, describe, expect, it, vi } from 'vitest';
import { judgeExcluding } from './examJudgeModel';

const seen = async () => {
  let exclude: string[] | undefined;
  const route = (async (o: { exclude?: string[] }) => {
    exclude = o.exclude;
    return { ok: true, value: 'x', attempts: [] };
  }) as never;
  const text = await judgeExcluding(() => ['gemini'], route)('p');
  return { exclude, text };
};

describe('juez de las preguntas de examen', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('normalmente no juzga quien escribio', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'g');
    vi.stubEnv('GROQ_API_KEY', 'q');
    vi.stubEnv('AI_GEMINI_ONLY', '');
    expect((await seen()).exclude).toEqual(['cohere', 'gemini']);
  });

  it('en el modo solo Gemini no se excluye a Gemini: si no, ninguna pregunta se juzgaba', async () => {
    vi.stubEnv('GEMINI_API_KEY', 'g');
    vi.stubEnv('AI_GEMINI_ONLY', '1');
    const r = await seen();
    expect(r.exclude).toEqual([]);
    expect(r.text).toBe('x');
  });
});
