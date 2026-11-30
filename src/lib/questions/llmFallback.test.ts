import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { callCohere, hasGenerationProvider } from './cohereGeneration';
import { judgeQuestionsBatch, resetQuotaBreaker } from './judge';
import { sharedHealth } from '@/lib/ai/gateway';

// fetch simulado por destino. Cada proveedor responde lo que el test le indique.
type Handler = (url: string, init?: any) => Response | Promise<Response>;
function stubFetch(handlers: { cohere?: Handler; openrouter?: Handler; gemini?: Handler }) {
  const calls = { cohere: 0, openrouter: 0, gemini: 0 };
  const f = vi.fn(async (url: any, init?: any) => {
    const u = String(url);
    if (u.includes('cohere.com')) {
      calls.cohere++;
      return handlers.cohere!(u, init);
    }
    if (u.includes('openrouter.ai')) {
      calls.openrouter++;
      return handlers.openrouter!(u, init);
    }
    if (u.includes('generativelanguage')) {
      calls.gemini++;
      return handlers.gemini!(u, init);
    }
    throw new Error('destino inesperado: ' + u);
  });
  vi.stubGlobal('fetch', f);
  return calls;
}

const questions = (n: number, tag = 'q') => Array.from({ length: n }, (_, i) => ({ type: 'true_false', q: `${tag}${i}`, ok: true, exp: 'e' }));
const cohereOk = (n: number) => new Response(JSON.stringify({ message: { content: [{ text: JSON.stringify({ questions: questions(n, 'cohere') }) }] } }), { status: 200 });
const orOk = (text: string) => new Response(JSON.stringify({ model: 'meta-llama/llama-3.3-70b-instruct', choices: [{ message: { content: text } }] }), { status: 200 });
const orQuestions = (n: number) => orOk(JSON.stringify({ questions: questions(n, 'or') }));

beforeEach(() => {
  sharedHealth.reset(); // el cortacircuito de la pasarela es global al proceso
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  process.env.COHERE_API_KEY = 'c';
  process.env.OPENROUTER_API_KEY = 'o';
  process.env.GEMINI_API_KEY = 'g';
  // Estas pruebas son de "Gemini primero, otros proveedores de respaldo" con UN modelo de Gemini; el respaldo entre modelos de Gemini
  // se prueba en geminiDirect.test.ts.
  process.env.GEMINI_MODEL_FALLBACKS = 'none';
  process.env.GEMINI_MODEL_JUDGE = 'gemini-3.5-flash'; // UN solo modelo: la cuota diaria es POR MODELO y con dos se probaria el segundo
  // La segunda opinion del juez (JUDGE_CONSENSUS) se prueba en judge.test.ts; aqui se aisla el flujo "Gemini primero, respaldo despues".
  process.env.JUDGE_CONSENSUS = '0';
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete process.env.COHERE_API_KEY;
  delete process.env.OPENROUTER_API_KEY;
  delete process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_MODEL_FALLBACKS;
  delete process.env.GEMINI_MODEL_JUDGE;
  delete process.env.JUDGE_CONSENSUS;
});

// El mecanismo de respaldo de Cohere se prueba SIN llave de Gemini (con ella, Gemini Flash va primero: ver el siguiente bloque y src/lib/study/chains.test.ts).
describe('generacion sin llave de Gemini: Cohere primero, OpenRouter de respaldo', () => {
  beforeEach(() => {
    delete process.env.GEMINI_API_KEY;
  });

  it('si Cohere responde bien, OpenRouter NO se llama', async () => {
    const calls = stubFetch({ cohere: () => cohereOk(10), openrouter: () => orQuestions(10) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(10);
    expect(r![0].q).toMatch(/^cohere/);
    expect(calls.openrouter).toBe(0);
  });

  it('Cohere caido (500): pasa a OpenRouter y devuelve sus preguntas', async () => {
    const calls = stubFetch({ cohere: () => new Response('boom', { status: 500 }), openrouter: () => orQuestions(10) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(10);
    expect(r![0].q).toMatch(/^or/);
    // Con respaldo disponible Cohere reintenta 2 veces, no 3.
    expect(calls.cohere).toBe(2);
    expect(calls.openrouter).toBe(1);
  }, 20_000);

  it('Cohere con la red caida (excepcion): no lanza y pasa al respaldo', async () => {
    const calls = stubFetch({
      cohere: () => {
        throw new TypeError('fetch failed');
      },
      openrouter: () => orQuestions(10),
    });
    await expect(callCohere('prompt', 10)).resolves.toHaveLength(10);
    expect(calls.openrouter).toBe(1);
  }, 20_000);

  it('Cohere da respuesta parcial: si el respaldo da mas, se usa el respaldo', async () => {
    stubFetch({ cohere: () => cohereOk(3), openrouter: () => orQuestions(10) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(10);
  }, 20_000);

  it('el respaldo NUNCA empeora lo que Cohere ya dio', async () => {
    stubFetch({ cohere: () => cohereOk(6), openrouter: () => orQuestions(2) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(6);
    expect(r![0].q).toMatch(/^cohere/);
  }, 20_000);

  it('sin llave de Cohere pero con OpenRouter, igual genera', async () => {
    delete process.env.COHERE_API_KEY;
    const calls = stubFetch({ openrouter: () => orQuestions(5) });
    expect(hasGenerationProvider()).toBe(true);
    await expect(callCohere('prompt', 5)).resolves.toHaveLength(5);
    expect(calls.cohere).toBe(0);
  });

  it('OpenRouter con llave invalida (401): no insiste', async () => {
    const calls = stubFetch({ cohere: () => new Response('x', { status: 500 }), openrouter: () => new Response('no', { status: 401 }) });
    expect(await callCohere('prompt', 10)).toBeNull();
    expect(calls.openrouter).toBe(1);
  }, 20_000);

  it('SIN llave de OpenRouter el comportamiento es el de siempre: 3 intentos y nada mas', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const calls = stubFetch({ cohere: () => new Response('boom', { status: 500 }) });
    expect(await callCohere('prompt', 10)).toBeNull();
    expect(calls.cohere).toBe(3);
    expect(calls.openrouter).toBe(0);
  }, 20_000);

  it('sin ningun proveedor no hay generacion', async () => {
    delete process.env.COHERE_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    expect(hasGenerationProvider()).toBe(false);
    expect(await callCohere('prompt', 10)).toBeNull();
  });
});

describe('juez: Gemini primero, OpenRouter cuando Gemini no puede', () => {
  const qs = [
    { id: 'a', type: 'true_false', q: 'La oferta sube con el precio', ok: true, exp: 'e' },
    { id: 'b', type: 'true_false', q: 'La demanda sube con el precio', ok: false, exp: 'e' },
  ];
  const verdicts = JSON.stringify({ verdicts: [{ index: 1, verdict: 'pass', reason: 'correcta' }, { index: 2, verdict: 'fail', reason: 'incorrecta' }] });
  const cuotaDiaria = () => new Response('{"error":{"details":[{"violations":[{"quotaId":"GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}}', { status: 429 });

  beforeEach(() => resetQuotaBreaker());

  it('cuota diaria de Gemini agotada: el veredicto lo da OpenRouter en vez de quedar en blanco', async () => {
    const calls = stubFetch({ gemini: cuotaDiaria, openrouter: () => orOk(verdicts) });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')).toEqual({ verdict: 'pass', reason: 'correcta' });
    expect(r.get('b')).toEqual({ verdict: 'fail', reason: 'incorrecta' });
    expect(calls.gemini).toBe(1);
    expect(calls.openrouter).toBe(1);
  });

  it('con el cortacircuito de cuota abierto sigue juzgando por el respaldo sin volver a tocar Gemini', async () => {
    const calls = stubFetch({ gemini: cuotaDiaria, openrouter: () => orOk(verdicts) });
    await judgeQuestionsBatch(qs, 'material');
    await judgeQuestionsBatch(qs, 'material');
    expect(calls.gemini).toBe(1);
    expect(calls.openrouter).toBe(2);
  });

  it('sin llave de Gemini tambien usa el respaldo', async () => {
    delete process.env.GEMINI_API_KEY;
    stubFetch({ openrouter: () => orOk(verdicts) });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')?.verdict).toBe('pass');
  });

  it('SEGURIDAD: si el respaldo tambien falla, NADIE queda aprobado por omision', async () => {
    stubFetch({ gemini: cuotaDiaria, openrouter: () => new Response('x', { status: 503 }) });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')).toBeNull();
    expect(r.get('b')).toBeNull();
  }, 20_000);

  it('SEGURIDAD: una respuesta ilegible del respaldo no inventa veredictos', async () => {
    stubFetch({ gemini: cuotaDiaria, openrouter: () => orOk('no es json') });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')).toBeNull();
  });

  it('SEGURIDAD: un lote con el numero de veredictos equivocado se descarta', async () => {
    stubFetch({ gemini: cuotaDiaria, openrouter: () => orOk(JSON.stringify({ verdicts: [{ index: 1, verdict: 'pass', reason: 'x' }] })) });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')).toBeNull();
  });

  it('sin llave de OpenRouter el juez se comporta como siempre: sin veredicto', async () => {
    delete process.env.OPENROUTER_API_KEY;
    const calls = stubFetch({ gemini: cuotaDiaria });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')).toBeNull();
    expect(calls.openrouter).toBe(0);
  });

  it('si Gemini responde, OpenRouter NO se llama', async () => {
    const geminiOk = () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: verdicts }] } }] }), { status: 200 });
    const calls = stubFetch({ gemini: geminiOk, openrouter: () => orOk(verdicts) });
    const r = await judgeQuestionsBatch(qs, 'material');
    expect(r.get('a')?.verdict).toBe('pass');
    expect(calls.openrouter).toBe(0);
  });
});

const read = (rel: string) =>
  fs.readFileSync(path.join(process.cwd(), rel), 'utf8').replace(new RegExp(String.fromCharCode(13) + String.fromCharCode(10), 'g'), String.fromCharCode(10));

describe('cableado', () => {
  it('ninguna ruta exige COHERE_API_KEY a secas: la puerta es hasGenerationProvider', () => {
    for (const f of ['src/app/api/generate-questions/route.ts', 'src/lib/questions/regeneratePool.ts']) {
      expect(read(f)).not.toContain('process.env.COHERE_API_KEY');
      expect(read(f)).toContain('hasGenerationProvider()');
    }
  });

  it('la llave de OpenRouter solo se lee en el servidor (nunca NEXT_PUBLIC_)', () => {
    expect(read('src/lib/ai/openrouter.ts')).not.toContain('NEXT_PUBLIC_OPENROUTER');
  });
});

// Con llave de Gemini, 3.5 Flash genera PRIMERO (medido el 2026-11-30). GENERATION_PRIMARY ya solo decide el orden de los respaldos.
describe('generacion: quien va primero (GENERATION_PRIMARY)', () => {
  const gemOk = (n: number) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({ questions: questions(n, 'gem') }) } }] }), { status: 200 });

  beforeEach(() => {
    process.env.AI_PROFILE = 'paid';
  });
  afterEach(() => {
    delete process.env.GENERATION_PRIMARY;
    delete process.env.AI_PROFILE;
  });

  it('por defecto (sin variable) Gemini genera y Cohere NO se llama', async () => {
    const calls = stubFetch({ cohere: () => cohereOk(10), openrouter: () => orQuestions(10), gemini: () => gemOk(10) });
    const r = await callCohere('prompt', 10);
    expect(r![0].q).toMatch(/^gem/);
    expect(calls.cohere + calls.openrouter).toBe(0);
  });

  it('si Gemini cae, por defecto responde Cohere', async () => {
    const calls = stubFetch({ cohere: () => cohereOk(10), openrouter: () => orQuestions(10), gemini: () => new Response('x', { status: 500 }) });
    expect((await callCohere('prompt', 10))![0].q).toMatch(/^cohere/);
    expect(calls.gemini).toBe(1);
  }, 20_000);

  it('gateway: Gemini genera y Cohere NO se llama', async () => {
    process.env.GENERATION_PRIMARY = 'gateway';
    const calls = stubFetch({ cohere: () => cohereOk(10), openrouter: () => orQuestions(10), gemini: () => gemOk(10) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(10);
    expect(r![0].q).toMatch(/^gem/);
    expect(calls.cohere).toBe(0);
    expect(calls.openrouter).toBe(0);
  });

  it('pide Gemini 3.5 Flash con razonamiento bajo', async () => {
    process.env.GENERATION_PRIMARY = 'gateway';
    stubFetch({ cohere: () => cohereOk(10), gemini: () => gemOk(10) });
    await callCohere('prompt', 10);
    const body = JSON.parse(((globalThis.fetch as any).mock.calls[0] as any)[1].body);
    expect(body.model).toBe('gemini-3.5-flash');
    expect(body.reasoning_effort).toBe('low');
  });

  it('gateway: si la pasarela no da suficientes, Cohere responde de respaldo y se devuelve lo mejor', async () => {
    process.env.GENERATION_PRIMARY = 'gateway';
    const calls = stubFetch({ cohere: () => cohereOk(10), openrouter: () => orQuestions(2), gemini: () => gemOk(2) });
    const r = await callCohere('prompt', 10);
    expect(r).toHaveLength(10);
    expect(r![0].q).toMatch(/^cohere/);
    expect(calls.cohere).toBeGreaterThanOrEqual(1);
  });

  it('gateway: si la pasarela da pocas y no hay llave de Cohere, devuelve lo que dio (no falla)', async () => {
    process.env.GENERATION_PRIMARY = 'gateway';
    delete process.env.COHERE_API_KEY;
    const calls = stubFetch({ openrouter: () => orQuestions(2), gemini: () => gemOk(2) });
    const r = await callCohere('prompt', 10);
    expect(r!.length).toBeGreaterThan(0);
    expect(r!.length).toBeLessThan(10);
    expect(calls.cohere).toBe(0);
  });

  it('sin Gemini ni otros en la pasarela: cae al camino de siempre (Cohere)', async () => {
    process.env.GENERATION_PRIMARY = 'gateway';
    delete process.env.GEMINI_API_KEY;
    delete process.env.OPENROUTER_API_KEY;
    const calls = stubFetch({ cohere: () => cohereOk(10) });
    const r = await callCohere('prompt', 10);
    expect(r![0].q).toMatch(/^cohere/);
    expect(calls.cohere).toBe(1);
  });
});
