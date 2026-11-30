// Genera las partes que falten del audio de un material con una voz, hasta un tiempo limite: se llama varias veces hasta terminar. Sin red propia: todo llega de fuera.
import type { Block } from './blocks';

export const TIME_BUDGET_MS = 45_000;

export interface ExistingPart {
  block_index: number;
  total_blocks: number;
  text_hash: string;
}

export interface GenerateDeps {
  synthesize: (text: string) => Promise<{ ok: true; mp3: Buffer; seconds: number } | { ok: false; reason: 'quota' | 'error' }>;
  save: (index: number, block: Block, total: number, audio: { mp3: Buffer; seconds: number }) => Promise<boolean>;
  now?: () => number;
}

export interface GenerateResult {
  total: number;
  done: number;
  generated: number;
  stopped: 'quota' | 'error' | null; // null = termino o se acabo el tiempo de esta tanda
}

export const isReady = (existing: readonly ExistingPart[], blocks: readonly Block[], index: number): boolean =>
  existing.some((p) => p.block_index === index && p.total_blocks === blocks.length && p.text_hash === blocks[index].hash);

export async function generateMissing(blocks: readonly Block[], existing: readonly ExistingPart[], deps: GenerateDeps): Promise<GenerateResult> {
  const now = deps.now ?? Date.now;
  const start = now();
  const missing = blocks.map((_, i) => i).filter((i) => !isReady(existing, blocks, i));
  let generated = 0;
  let stopped: GenerateResult['stopped'] = null;
  for (const i of missing) {
    if (generated > 0 && now() - start > TIME_BUDGET_MS) break;
    const audio = await deps.synthesize(blocks[i].spoken);
    if (!audio.ok) {
      stopped = audio.reason;
      break;
    }
    if (!(await deps.save(i, blocks[i], blocks.length, audio))) {
      stopped = 'error';
      break;
    }
    generated++;
  }
  return { total: blocks.length, done: blocks.length - missing.length + generated, generated, stopped };
}
