// La voz de IA entrega audio sin comprimir (WAV): se pasa a MP3 de voz para que ocupe unas diez veces menos.
import { Mp3Encoder } from '@breezystack/lamejs';

export interface Pcm {
  samples: Int16Array;
  sampleRate: number;
}

export const MP3_KBPS = 32;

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
  return Buffer.concat(parts);
}

export const secondsOf = ({ samples, sampleRate }: Pcm): number => Math.round((samples.length / sampleRate) * 10) / 10;
