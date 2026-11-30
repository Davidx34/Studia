// Las partes en que se genera el audio: frases seguidas de una misma seccion, hasta un tamaño que la voz lea de una vez. Solo servidor (usa node:crypto).
import { createHash } from 'node:crypto';
import { forVoice, toSections } from './speech';

export const BLOCK_CHARS = 1200;
// Cambiarla obliga a regenerar el audio ya guardado (la huella deja de coincidir). «2»: los de 32 kbps salieron mudos.
export const ENCODING_VERSION = '2';

export interface Block {
  title: string;
  content: string; // lo que ve el estudiante
  spoken: string; // lo que se le entrega a la voz
  hash: string;
}

export function toBlocks(chunks: readonly { content: string }[], maxChars = BLOCK_CHARS): Block[] {
  const blocks: Block[] = [];
  for (const section of toSections(chunks)) {
    let content: string[] = [];
    let spoken: string[] = [];
    const flush = () => {
      if (spoken.length === 0) return;
      const text = spoken.join(' ');
      blocks.push({ title: section.title, content: content.join(' '), spoken: text, hash: createHash('sha256').update(`${ENCODING_VERSION}:${text}`).digest('hex') });
      content = [];
      spoken = [];
    };
    for (const s of section.sentences) {
      const next = forVoice(s.spoken);
      if (spoken.length > 0 && spoken.join(' ').length + next.length + 1 > maxChars) flush();
      content.push(s.text);
      spoken.push(next);
    }
    flush();
  }
  return blocks;
}
