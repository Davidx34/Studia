// Una parte de texto -> audio con una voz de Gemini. Solo servidor: la clave nunca sale de aqui.
import { parseWav, type Pcm } from './mp3';

export const TTS_MODEL = 'gemini-3.8-flash-tts';
const TIMEOUT_MS = 90_000;

export type TtsResult = { ok: true; pcm: Pcm } | { ok: false; reason: 'quota' | 'error'; detail: string };

// Los 5xx suelen ser pasajeros (servicio ocupado): se reintenta un par de veces. El limite de uso (429) NO: se respeta.
export const RETRY_DELAYS_MS = [3_000, 8_000];

export async function synthesize(
  text: string,
  voice: string,
  env: Record<string, string | undefined> = process.env,
  doFetch: typeof fetch = fetch,
  wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<TtsResult> {
  let result = await once(text, voice, env, doFetch);
  for (const delay of RETRY_DELAYS_MS) {
    if (result.ok || !/^HTTP 5\d\d$/.test(result.detail)) break;
    await wait(delay);
    result = await once(text, voice, env, doFetch);
  }
  return result;
}

async function once(text: string, voice: string, env: Record<string, string | undefined>, doFetch: typeof fetch): Promise<TtsResult> {
  const key = env.GEMINI_API_KEY;
  if (!key) return { ok: false, reason: 'error', detail: 'sin clave' };
  try {
    const res = await doFetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: { 'x-goog-api-key': key, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: env.TTS_MODEL?.trim() || TTS_MODEL,
        input: [{ type: 'user_input', content: [{ type: 'text', text }] }],
        response_format: { type: 'audio' },
        generation_config: { speech_config: [{ voice }] },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 429) return { ok: false, reason: 'quota', detail: 'HTTP 429' };
    if (!res.ok) return { ok: false, reason: 'error', detail: `HTTP ${res.status}` };
    const json: any = await res.json();
    const audio = (json?.steps ?? []).flatMap((s: any) => s?.content ?? []).find((c: any) => c?.type === 'audio');
    const pcm = typeof audio?.data === 'string' ? parseWav(Buffer.from(audio.data, 'base64')) : null;
    return pcm ? { ok: true, pcm } : { ok: false, reason: 'error', detail: 'respuesta sin audio' };
  } catch (e) {
    return { ok: false, reason: 'error', detail: e instanceof Error ? e.name : 'fallo de red' };
  }
}
