import { describe, expect, it } from 'vitest';
import { chainFor, chainWithCohere, geminiOnly, GEMINI_ONLY_CHAINS } from './providers';
import { routeText } from './router';
import { HealthTracker } from './health';
import { buildAiStatus } from './status';
import { studyChain, labChain } from '@/lib/study/generate';
import { questionChain } from '@/lib/questions/cohereGeneration';

const ALL = { GEMINI_API_KEY: 'g', COHERE_API_KEY: 'c', GROQ_API_KEY: 'q', CEREBRAS_API_KEY: 'e', MISTRAL_API_KEY: 'm', OPENAI_API_KEY: 'o' };
const ON = { ...ALL, AI_GEMINI_ONLY: '1' };
const names = (c: { provider: string; model: string }[]) => c.map((x) => `${x.provider}/${x.model}`);

describe('modo solo Gemini (AI_GEMINI_ONLY=1)', () => {
  it('solo se activa con la variable en 1 Y con llave de Gemini', () => {
    expect(geminiOnly(ON)).toBe(true);
    expect(geminiOnly(ALL)).toBe(false);
    expect(geminiOnly({ ...ON, AI_GEMINI_ONLY: '0' })).toBe(false);
    expect(geminiOnly({ AI_GEMINI_ONLY: '1' })).toBe(false); // sin llave: todo queda como antes
    expect(geminiOnly({ AI_GEMINI_ONLY: '1', GEMINI_API_KEY: '  ' })).toBe(false);
  });

  it('todas las tareas usan solo Gemini, con el mejor modelo primero', () => {
    for (const task of ['generation', 'judge', 'analysis', 'study'] as const) {
      const chain = chainFor(task, ON);
      expect(chain.length).toBeGreaterThan(0);
      expect(chain.every((c) => c.provider === 'gemini')).toBe(true);
      expect(chain).toEqual(GEMINI_ONLY_CHAINS[task]);
    }
    expect(names(chainFor('generation', ON))[0]).toBe('gemini/gemini-3.5-flash');
    expect(names(chainFor('analysis', ON))[0]).toBe('gemini/gemini-3.5-flash-lite');
  });

  it('sin la variable nada cambia: la cadena de generacion sigue empezando por otros proveedores', () => {
    expect(chainFor('generation', ALL).some((c) => c.provider !== 'gemini')).toBe(true);
  });

  it('el perfil de pago y AI_CHAIN no meten otros proveedores; AI_CHAIN solo aporta lo de Gemini', () => {
    expect(chainFor('study', { ...ON, AI_PROFILE: 'paid' }).every((c) => c.provider === 'gemini')).toBe(true);
    expect(names(chainFor('study', { ...ON, AI_CHAIN_STUDY: 'groq:x,gemini:gemini-3.1-flash-lite,cohere:y' }))).toEqual(['gemini/gemini-3.1-flash-lite']);
    expect(names(chainFor('study', { ...ON, AI_CHAIN_STUDY: 'groq:x' }))).toEqual(names(GEMINI_ONLY_CHAINS.study));
  });

  it('Cohere no se agrega en ninguna posicion', () => {
    expect(chainWithCohere('study', 'first', ON).some((c) => c.provider === 'cohere')).toBe(false);
    expect(chainWithCohere('generation', 'last', ON).some((c) => c.provider === 'cohere')).toBe(false);
    expect(chainWithCohere('study', 'first', ALL)[0].provider).toBe('cohere'); // sin la variable, igual que antes
  });

  it('las cadenas de estudio, laboratorio, preguntas y analisis salen solo con Gemini', () => {
    expect(studyChain(ON).every((c) => c.provider === 'gemini')).toBe(true);
    expect(labChain(ON).every((c) => c.provider === 'gemini')).toBe(true);
    expect(labChain(ON).length).toBeGreaterThan(0);
    expect(questionChain(ON).every((c) => c.provider === 'gemini')).toBe(true);
    expect(questionChain({ ...ON, GENERATION_PRIMARY: 'gateway' }).every((c) => c.provider === 'gemini')).toBe(true);
    expect(names(studyChain(ON))[0]).toBe('gemini/gemini-3.5-flash');
  });

  it('el estado de la pasarela lo informa', () => {
    expect(buildAiStatus(ON).flags.geminiOnly).toBe(true);
    expect(buildAiStatus(ALL).flags.geminiOnly).toBe(false);
  });
});

describe('modo solo Gemini: reintentos y nada de respaldo', () => {
  const ok = (t: string) => new Response(JSON.stringify({ choices: [{ message: { content: t } }] }), { status: 200 });
  const opts = (fetchImpl: typeof fetch, env: Record<string, string>) => ({ task: 'study' as const, prompt: 'x', deps: { env, fetchImpl, health: new HealthTracker(), sleep: async () => {} } });

  it('un fallo pasajero de Gemini se reintenta al mismo modelo y no cae a otro proveedor', async () => {
    const hosts: string[] = [];
    let n = 0;
    const f = (async (url: any) => {
      hosts.push(String(url));
      return ++n === 1 ? new Response('{}', { status: 503 }) : ok('hola');
    }) as unknown as typeof fetch;
    const r = await routeText(opts(f, ON));
    expect(r.ok && r.provider).toBe('gemini');
    expect(r.attempts.map((a) => a.ok)).toEqual([false, true]);
    expect(hosts.every((h) => h.includes('generativelanguage'))).toBe(true);
  });

  it('si Gemini no responde, la tarea falla: no se llama a Cohere ni a Groq', async () => {
    const hosts: string[] = [];
    const f = (async (url: any) => {
      hosts.push(String(url));
      return new Response('{}', { status: 503 });
    }) as unknown as typeof fetch;
    const r = await routeText(opts(f, ON));
    expect(r.ok).toBe(false);
    expect(hosts.length).toBeGreaterThan(0);
    expect(hosts.every((h) => h.includes('generativelanguage'))).toBe(true);
  });

  it('sin la variable, un fallo pasa al siguiente proveedor como siempre', async () => {
    const hosts: string[] = [];
    const f = (async (url: any) => {
      hosts.push(String(url));
      return String(url).includes('generativelanguage') ? new Response('{}', { status: 503 }) : ok('hola');
    }) as unknown as typeof fetch;
    const r = await routeText(opts(f, { ...ALL, AI_CHAIN_STUDY: 'gemini:gemini-3.5-flash,groq:openai/gpt-oss-120b' }));
    expect(r.ok && r.provider).toBe('groq');
  });
});
