import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { labChain, studyChain, STUDY_QUALITY_MODEL } from './generate';
import { questionChain, GENERATION_QUALITY_MODEL } from '@/lib/questions/cohereGeneration';

const names = (c: { provider: string; model: string }[]) => c.map((x) => `${x.provider}:${x.model}`);
const base = { GEMINI_API_KEY: 'g', COHERE_API_KEY: 'c', GROQ_API_KEY: 'q' };

describe('quien escribe las preguntas de las lecciones', () => {
  it('Gemini Flash primero, con y sin GENERATION_PRIMARY', () => {
    expect(names(questionChain(base))[0]).toBe(`gemini:${GENERATION_QUALITY_MODEL}`);
    expect(names(questionChain(base))[1].startsWith('cohere:')).toBe(true);
    const paid = names(questionChain({ ...base, GENERATION_PRIMARY: 'gateway', AI_PROFILE: 'paid' }));
    expect(paid[0]).toBe(`gemini:${GENERATION_QUALITY_MODEL}`);
    expect(new Set(paid).size).toBe(paid.length);
  });
  it('AI_CHAIN_GENERATION manda; sin llave de Gemini queda como antes', () => {
    expect(names(questionChain({ ...base, GENERATION_PRIMARY: 'gateway', AI_CHAIN_GENERATION: 'groq:openai/gpt-oss-120b' }))[0]).toBe('groq:openai/gpt-oss-120b');
    expect(names(questionChain({ COHERE_API_KEY: 'c', GROQ_API_KEY: 'q' }))[0].startsWith('cohere:')).toBe(true);
  });
});

describe('que modelo va primero', () => {
  it('memoria, plan, examenes y fichas: Gemini Flash primero y Cohere de respaldo', () => {
    const chain = names(studyChain(base));
    expect(chain[0]).toBe(`gemini:${STUDY_QUALITY_MODEL}`);
    expect(chain[1].startsWith('cohere:')).toBe(true);
  });
  it('con el perfil de pago no se repite el modelo', () => {
    const chain = names(studyChain({ ...base, AI_PROFILE: 'paid' }));
    expect(new Set(chain).size).toBe(chain.length);
  });
  it('sin llave de Gemini todo queda como antes', () => {
    expect(names(studyChain({ COHERE_API_KEY: 'c', GROQ_API_KEY: 'q' }))[0].startsWith('cohere:')).toBe(true);
  });
  it('AI_CHAIN_STUDY del entorno manda, en los dos caminos', () => {
    const env = { ...base, AI_CHAIN_STUDY: 'groq:openai/gpt-oss-120b,cohere:c4ai-aya-expanse-32b' };
    expect(names(studyChain(env))).toEqual(['groq:openai/gpt-oss-120b', 'cohere:c4ai-aya-expanse-32b']);
    expect(names(labChain(env))).toEqual(['groq:openai/gpt-oss-120b', 'cohere:c4ai-aya-expanse-32b']);
  });
  it('STUDY_MODEL cambia el modelo de Gemini sin tocar codigo', () => {
    expect(names(studyChain({ ...base, STUDY_MODEL: 'gemini-otro' }))[0]).toBe('gemini:gemini-otro');
  });
  it('laboratorios: Cohere primero y sin Gemini, aunque el perfil de pago lo ponga en la cadena', () => {
    const chain = names(labChain({ ...base, AI_PROFILE: 'paid' }));
    expect(chain[0].startsWith('cohere:')).toBe(true);
    expect(chain.some((c) => c.startsWith('gemini:'))).toBe(false);
  });
  it('si solo hay Gemini, el laboratorio no se queda sin modelo', () => {
    expect(names(labChain({ GEMINI_API_KEY: 'g', AI_PROFILE: 'paid' })).length).toBeGreaterThan(0);
  });
  it('la ruta de laboratorios usa su propio camino', () => {
    const route = fs.readFileSync(path.join(process.cwd(), 'src/app/api/lab/design/route.ts'), 'utf8');
    expect(route).toContain('callLabModel');
    expect(route).not.toContain('callStudyModel');
  });
});
