import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { completeVoices, isAiVoice, AI_VOICES, type AudioRow } from './aiVoices';
import { toBlocks } from './blocks';
import { generateMissing, TIME_BUDGET_MS, type ExistingPart } from './generate';
import { isSilentEncoding, parseWav, pcmToMp3, secondsOf, MP3_KBPS } from './mp3';
import { Mp3Encoder } from '@breezystack/lamejs';
import { synthesize } from './tts';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');

function wav(samples: number, sampleRate = 24000): Buffer {
  const b = Buffer.alloc(44 + samples * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + samples * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(sampleRate, 24);
  b.writeUInt32LE(sampleRate * 2, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) b.writeInt16LE(Math.round(8000 * Math.sin((2 * Math.PI * 220 * i) / sampleRate)), 44 + i * 2);
  return b;
}

// Señal parecida a la voz (dos tonos con ruido y volumen que sube y baja).
function speechLike(n: number): Int16Array {
  let seed = 7;
  const out = new Int16Array(n);
  for (let i = 0; i < n; i++) {
    seed = (seed * 48271) % 2147483647;
    const env = 0.5 + 0.5 * Math.sin(i / 2400);
    out[i] = Math.round(env * (5000 * Math.sin(i / 17) + 3000 * Math.sin(i / 5.3) + 2000 * (seed / 2147483647 - 0.5)));
  }
  return out;
}

function encodeAt(samples: Int16Array, kbps: number): Buffer {
  const enc = new Mp3Encoder(1, 24000, kbps);
  const parts: Buffer[] = [];
  for (let i = 0; i < samples.length; i += 1152) parts.push(Buffer.from(enc.encodeBuffer(samples.subarray(i, i + 1152))));
  parts.push(Buffer.from(enc.flush()));
  return Buffer.concat(parts);
}

describe('REGRESION: el audio no puede salir mudo', () => {
  const samples = speechLike(24000 * 3);
  it('a 32 kbps la libreria devuelve silencio sin quejarse, y se detecta', () => {
    expect(isSilentEncoding(encodeAt(samples, 32), samples)).toBe(true);
  });
  it('a la calidad que usa la app sale con sonido', () => {
    expect(MP3_KBPS).toBeGreaterThanOrEqual(40);
    expect(isSilentEncoding(pcmToMp3({ samples, sampleRate: 24000 }), samples)).toBe(false);
  });
  it('una entrada que ya era silencio no se toma por fallo', () => {
    const quiet = new Int16Array(24000);
    expect(() => pcmToMp3({ samples: quiet, sampleRate: 24000 })).not.toThrow();
  });
});

describe('compresion', () => {
  it('lee el WAV y lo deja en un MP3 unas ocho veces mas pequeño', () => {
    const bytes = wav(24000 * 3);
    const pcm = parseWav(bytes)!;
    expect(pcm.sampleRate).toBe(24000);
    expect(secondsOf(pcm)).toBe(3);
    const mp3 = pcmToMp3(pcm);
    expect(mp3[0]).toBe(0xff); // cabecera de trama MPEG
    expect(mp3.length).toBeGreaterThan(8000);
    expect(mp3.length).toBeLessThan(bytes.length / 6);
  });
  it('rechaza lo que no es un WAV de voz', () => {
    expect(parseWav(Buffer.from('no es audio, de verdad que no lo es, ni un poco siquiera'))).toBeNull();
    const stereo = wav(100);
    stereo.writeUInt16LE(2, 22);
    expect(parseWav(stereo)).toBeNull();
  });
});

describe('llamada a la voz', () => {
  const env = { GEMINI_API_KEY: 'clave-de-prueba' };
  const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;
  it('manda la clave en la cabecera (nunca en la direccion) y devuelve el audio', async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ steps: [{ type: 'model_output', content: [{ type: 'audio', data: wav(2400).toString('base64') }] }] })));
    const r = await synthesize('hola', 'Sulafat', env, f as unknown as typeof fetch);
    expect(r.ok).toBe(true);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('clave-de-prueba');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe('clave-de-prueba');
    expect(String(init.body)).toContain('"voice":"Sulafat"');
  });
  it('distingue el limite de uso de otros fallos', async () => {
    expect(await synthesize('x', 'Achird', env, reply(429, {}))).toMatchObject({ ok: false, reason: 'quota' });
    const busy = reply(503, {});
    expect(await synthesize('x', 'Achird', env, busy, async () => {})).toMatchObject({ ok: false, reason: 'error' });
    expect(vi.mocked(busy)).toHaveBeenCalledTimes(3); // dos reintentos para un servicio ocupado
    const limited = reply(429, {});
    await synthesize('x', 'Achird', env, limited, async () => {});
    expect(vi.mocked(limited)).toHaveBeenCalledTimes(1); // el limite de uso no se insiste
    expect(await synthesize('x', 'Achird', env, reply(200, { steps: [] }))).toMatchObject({ ok: false, reason: 'error' });
    expect(await synthesize('x', 'Achird', {})).toMatchObject({ ok: false, reason: 'error' });
  });
});

describe('partes', () => {
  const chunks = [{ content: `[Sección: Uno]\n${'Esta es una frase de prueba para las partes. '.repeat(60)}` }, { content: '[Sección: Dos]\nOtra sección corta con $x^2$.' }];
  it('no mezcla secciones, respeta el tamaño y no pierde texto', () => {
    const blocks = toBlocks(chunks, 300);
    expect(blocks.length).toBeGreaterThan(2);
    expect(Math.max(...blocks.map((b) => b.spoken.length))).toBeLessThanOrEqual(300);
    expect(blocks[blocks.length - 1]).toMatchObject({ title: 'Dos', content: 'Otra sección corta con $x^2$.', spoken: 'Otra sección corta con x al cuadrado.' });
    expect(new Set(blocks.map((b) => b.hash)).size).toBeGreaterThan(1);
  });

  const blocks = toBlocks(chunks, 300);
  const ok = async () => ({ ok: true as const, mp3: Buffer.from([255]), seconds: 1 });
  const ready = (i: number): ExistingPart => ({ block_index: i, total_blocks: blocks.length, text_hash: blocks[i].hash });

  it('solo genera lo que falta o cambio', async () => {
    const saved: number[] = [];
    const r = await generateMissing(blocks, [ready(0), { ...ready(1), text_hash: 'viejo' }], { synthesize: ok, save: async (i) => (saved.push(i), true) });
    expect(saved[0]).toBe(1);
    expect(r).toMatchObject({ total: blocks.length, done: blocks.length, stopped: null });
  });
  it('si el proveedor frena, conserva lo hecho y lo dice', async () => {
    let n = 0;
    const r = await generateMissing(blocks, [], { synthesize: async () => (n++ === 0 ? ok() : { ok: false, reason: 'quota' }), save: async () => true });
    expect(r).toMatchObject({ done: 1, generated: 1, stopped: 'quota' });
  });
  it('corta la tanda por tiempo, pero siempre avanza al menos una parte', async () => {
    let t = 0;
    const r = await generateMissing(blocks, [], { synthesize: async () => ((t += TIME_BUDGET_MS * 2), ok()), save: async () => true, now: () => t });
    expect(r).toMatchObject({ generated: 1, stopped: null });
  });
  it('al estudiante solo se le ofrece una voz completa', () => {
    const row = (voice: string, block_index: number, total_blocks = 2): AudioRow => ({ voice, block_index, total_blocks, title: '', content: '', storage_path: 'x', seconds: 1 });
    const voices = completeVoices([row('Charon', 1), row('Charon', 0), row('Sulafat', 0), row('Achird', 0, 1), row('Desconocida', 0, 1)]);
    expect(Array.from(voices.keys())).toEqual(['Achird', 'Charon']);
    expect(voices.get('Charon')!.map((r) => r.block_index)).toEqual([0, 1]);
  });
  it('las voces son las tres que eligio el profesor', () => {
    expect(AI_VOICES.map((v) => v.id)).toEqual(['Sulafat', 'Achird', 'Charon']);
    expect(isAiVoice('Puck')).toBe(false);
  });
});

describe('seguridad', () => {
  const route = read('src/app/api/materials/audio/route.ts');
  const sql = read('supabase/migrations/105_audio_de_materiales.sql');
  it('solo el profesor dueño genera, y el cupo se consume antes de llamar a la voz', () => {
    expect(route).toContain(".eq('teacher_id', user.id)");
    expect(route.indexOf(".eq('teacher_id', user.id)")).toBeLessThan(route.indexOf('createAdminSupabase()'));
    expect(route.indexOf('consumeQuota(')).toBeLessThan(route.indexOf('synthesize(text, voice)'));
  });
  it('la tabla solo se lee desde el navegador y el bucket es privado', () => {
    expect(sql).toContain('ENABLE ROW LEVEL SECURITY');
    expect(sql).toContain('REVOKE ALL ON public.material_audio FROM PUBLIC, anon, authenticated');
    expect(sql).toContain('GRANT SELECT ON public.material_audio TO authenticated');
    expect(sql).not.toMatch(/GRANT[^;]*(INSERT|UPDATE|DELETE)[^;]*authenticated/);
    expect(sql).toContain("'material-audio', 'material-audio', false");
    expect(sql).not.toMatch(/FOR (INSERT|UPDATE|DELETE|ALL)/);
  });
});
