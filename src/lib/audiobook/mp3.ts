// La voz de IA entrega audio sin comprimir (WAV): se pasa a MP3 de voz para que ocupe unas diez veces menos.
import { Mp3Encoder } from '@breezystack/lamejs';

export interface Pcm {
  samples: Int16Array;
  sampleRate: number;
}

// No bajar de 40: ver isSilentEncoding.
export const MP3_KBPS = 48;

/** Lee un WAV PCM de 16 bits y un canal; null si no lo es. */
export function parseWav(bytes: Buffer): Pcm | null {
  if (bytes.length < 44 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WAVE') return null;
  let sampleRate = 0;
  for (let at = 12; at + 8 <= bytes.length; ) {
    const id = bytes.toString('ascii', at, at + 4);
    const size = bytes.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === 'fmt ') {
      if (bytes.readUInt16LE(body) !== 1 || bytes.readUInt16LE(body + 2) !== 1 || bytes.readUInt16LE(body + 14) !== 16) return null;
      sampleRate = bytes.readUInt32LE(body + 4);
    } else if (id === 'data') {
      // Algunos generadores declaran un tamaño que no coincide: manda lo que realmente llego.
      const length = Math.floor(Math.min(size, bytes.length - body) / 2);
      if (!sampleRate || length === 0) return null;
      const samples = new Int16Array(length);
      for (let i = 0; i < length; i++) samples[i] = bytes.readInt16LE(body + i * 2);
      return { samples, sampleRate };
    }
    at = body + size + (size % 2);
  }
  return null;
}

/**
 * Un MP3 mudo es casi todo ceros (85 % medido); uno con voz, menos del 10 %. Con la entrada en silencio no se juzga.
 * REGRESION 2026-11-30: a 32 kbps y 24 kHz esta libreria devolvia silencio SIN dar error y se guardaron 78 minutos mudos.
 */
export function isSilentEncoding(mp3: Buffer, samples: Int16Array): boolean {
  let sum = 0;
  for (let i = 0; i < samples.length; i++) sum += Math.abs(samples[i]);
  if (sum / Math.max(1, samples.length) < 200) return false;
  let zeros = 0;
  for (let i = 0; i < mp3.length; i++) if (mp3[i] === 0) zeros++;
  return zeros / Math.max(1, mp3.length) > 0.4;
}

/** Lanza si el resultado sale mudo: es preferible fallar a guardar silencio. */
export function pcmToMp3({ samples, sampleRate }: Pcm): Buffer {
  const encoder = new Mp3Encoder(1, sampleRate, MP3_KBPS);
  const parts: Buffer[] = [];
  const FRAME = 1152;
  for (let i = 0; i < samples.length; i += FRAME) {
    const out = encoder.encodeBuffer(samples.subarray(i, i + FRAME));
    if (out.length) parts.push(Buffer.from(out));
  }
  const tail = encoder.flush();
  if (tail.length) parts.push(Buffer.from(tail));
  const mp3 = Buffer.concat(parts);
  if (isSilentEncoding(mp3, samples)) throw new Error('el audio comprimido salio mudo');
  return mp3;
}

export const secondsOf = ({ samples, sampleRate }: Pcm): number => Math.round((samples.length / sampleRate) * 10) / 10;
