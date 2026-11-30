import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { MAGNIFIER, STAR, suspect, type Sprite } from './sprites';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');
const all: [string, Sprite][] = [
  ['estrella', STAR],
  ['lupa', MAGNIFIER],
  ...[0, 1, 2, 3].flatMap((i) => (['neutral', 'happy', 'villain'] as const).map((m) => [`sospechoso ${i} ${m}`, suspect(i, m)] as [string, Sprite])),
];

describe('sprites', () => {
  it.each(all)('%s: filas del mismo ancho y todas las letras con color', (_name, sprite) => {
    expect(new Set(sprite.rows.map((r) => r.length)).size).toBe(1);
    for (const ch of new Set(sprite.rows.join(''))) if (ch !== '.') expect(sprite.palette[ch], `letra «${ch}»`).toMatch(/^#[0-9a-f]{6}$/);
  });
  it('los sospechosos se distinguen y los colores se repiten sin romper', () => {
    expect(new Set([0, 1, 2, 3].map((i) => suspect(i).palette.c)).size).toBe(4);
    expect(suspect(4)).toEqual(suspect(0));
    expect(suspect(0, 'villain').rows).not.toEqual(suspect(0).rows);
  });
});

describe('juego del impostor en 8 bits', () => {
  const game = read('src/components/minigames/ImpostorCognitivoGame.tsx');
  it('el resultado se dice con texto, no solo con color o dibujo', () => {
    for (const t of ['mentía', 'decía la verdad', 'lo acusaste', '¡Atrapaste al impostor!']) expect(game).toContain(t);
  });
  it('no repite los sonidos de acierto y error que ya pone la leccion', () => {
    expect(game).toContain("play('click')");
    expect(game).not.toMatch(/play\('(coin|error|fanfare|levelUp)'\)/);
  });
  it('respeta «reducir movimiento»', () => {
    const css = read('src/app/globals.css');
    const reduced = css.slice(css.lastIndexOf('@media (prefers-reduced-motion: reduce)'));
    for (const c of ['.px-bob', '.px-shake', '.px-pop', '.px-btn', '.px-burst']) expect(reduced).toContain(c);
  });
});
