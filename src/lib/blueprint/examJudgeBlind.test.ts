import { describe, expect, it } from 'vitest';
import { judgeExamQuestion } from './examJudge';
import type { ExamQuestion } from './examQuestion';

const SENTENCE = 'La fusión es el paso de sólido a líquido.';
const chunks = [{ materialName: 'm.md', text: `Cambios de estado. ${SENTENCE} Fin.` }];
const question = (ok: boolean) => ({ type: 'true_false', q: 'La fusión es el paso de líquido a sólido.', ok, exp: 'EXPLICACION-SECRETA' }) as unknown as ExamQuestion;
const blind = (verdict: string, evidence = SENTENCE) => JSON.stringify({ verdict, evidence });
const normal = JSON.stringify({ answerSupported: true, answerEvidence: SENTENCE, claims: [], ambiguous: false, problems: [] });
const script = (...replies: (string | null)[]) => {
  const prompts: string[] = [];
  const model = async (p: string) => {
    prompts.push(p);
    return replies[prompts.length - 1] ?? null;
  };
  return { prompts, model };
};

describe('verdadero o falso a ciegas', () => {
  it('la primera pregunta al juez no lleva ni la clave ni la explicacion', async () => {
    const s = script(blind('falsa'), normal);
    await judgeExamQuestion(question(false), chunks, s.model);
    expect(s.prompts[0]).not.toContain('EXPLICACION-SECRETA');
    expect(s.prompts[0]).not.toMatch(/segun la pregunta/);
  });

  it('una clave contraria a lo que dice el material se rechaza sin seguir preguntando', async () => {
    const s = script(blind('falsa'), normal);
    const r = await judgeExamQuestion(question(true), chunks, s.model);
    expect(r.verdict).toBe('unsupported');
    expect(r.modelCalls).toBe(1);
    expect(r.problems[0]).toContain('La clave dice VERDADERO');
  });

  it('si coincide, sigue la revision normal', async () => {
    const r = await judgeExamQuestion(question(false), chunks, script(blind('falsa'), normal).model);
    expect(r).toMatchObject({ verdict: 'supported', modelCalls: 2 });
  });

  it('sin cita textual, sin saberlo o sin respuesta nunca queda como respaldada', async () => {
    const invented = blind('falsa', 'una frase que no esta en el material');
    expect((await judgeExamQuestion(question(false), chunks, script(invented, invented).model)).verdict).toBe('unclear');
    expect((await judgeExamQuestion(question(false), chunks, script(blind('no_se_sabe')).model)).verdict).toBe('unclear');
    expect((await judgeExamQuestion(question(false), chunks, script(null).model)).verdict).toBe('unclear');
  });
});
