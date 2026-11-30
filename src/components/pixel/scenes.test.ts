import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import * as icons from './icons';
import { QUESTION_SCENES } from './QuestionScene';

const read = (p: string) => fs.readFileSync(path.join(process.cwd(), p), 'utf8').replace(/\r\n/g, '\n');
const page = read('src/app/(student)/lesson/[id]/page.tsx');

describe('objetos de las misiones', () => {
  it.each(Object.entries(icons))('%s: filas del mismo ancho y todas las letras con color', (_name, sprite) => {
    expect(new Set(sprite.rows.map((r) => r.length)).size).toBe(1);
    for (const ch of new Set(sprite.rows.join(''))) if (ch !== '.') expect(sprite.palette[ch], `letra «${ch}»`).toBeDefined();
  });
});

describe('todas las preguntas tienen escena', () => {
  it('cada tipo que la leccion dibuja tiene mision (el impostor dibuja la suya)', () => {
    const types = new Set(Array.from(page.matchAll(/q\.type === '([a-z_]+)'/g), (m) => m[1]));
    types.delete('impostor_cognitivo');
    expect(types.size).toBeGreaterThanOrEqual(12);
    for (const t of types) expect(QUESTION_SCENES[t], t).toBeDefined();
    expect(page).toContain('<QuestionScene');
  });
});

describe('todos los juegos usan el mismo marco', () => {
  const GAMES = ['AlquimiaConceptualGame', 'CategoriesGame', 'CuartoCrisisGame', 'ElDescifrador', 'FlashcardGame', 'ImpostorCognitivoGame', 'JuicioConocimientoGame', 'TimelineGame'];
  it.each(GAMES)('%s: marcos de pixel, resultado comun, toque con sonido y sin emojis', (name) => {
    const src = read(`src/components/minigames/${name}.tsx`);
    expect(src).toMatch(/px-box|px-key/);
    expect(src).toContain('<PixelResult');
    expect(src).toContain("play('click')");
    // Los emojis que hacian de icono ya son dibujos; los mensajes de Toñito siguen igual.
    for (const emoji of ['🕵', '🎭', '⚗', '🚨', '⚖', '💡', '❓', '📊', '🔁', '❌']) expect(src, emoji).not.toContain(emoji);
  });
});

describe('estilos', () => {
  it('REGRESION: .px-key no fija «position»: las caras de las cartas son absolutas y se quedaban aplastadas', () => {
    const css = read('src/app/globals.css');
    expect(css.match(/^\.px-key \{[^}]*\}/m)![0]).not.toContain('position');
  });
});
