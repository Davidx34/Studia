// Arte propio en pixeles: cada fila es una linea del dibujo y cada letra un color. «.» es transparente. Sin archivos que descargar ni licencias que atribuir.

export type Palette = Record<string, string>;

export interface Sprite {
  rows: readonly string[];
  palette: Palette;
}

const INK = '#1b1030';

const face = (eyes: string, mouth: string, chin: string, top: string): readonly string[] => [
  top,
  '......kkkk......',
  '....kkhhhhkk....',
  '...khhhhhhhhk...',
  '...khsssssshk...',
  eyes,
  '...kssssssssk...',
  mouth,
  chin,
  '.....kkkkkk.....',
  '...kcccccccck...',
  '..kcccccccccck..',
  '..kskcccccckck..',
  '....kcccccck....',
  '....kllkkllk....',
  '...kkkk..kkkk...',
];

const NEUTRAL = face('...kssessessk...', '...ksssmmsssk...', '....kssssssk....', '................');
const HAPPY = face('...kssessessk...', '...kssmssmssk...', '....kssmmssk....', '................');
// Desenmascarado: antifaz, sonrisa torcida y cuernitos.
const VILLAIN = face('...kxxexxexxk...', '...kssmmmmssk...', '....kssssssk....', '....x......x....');

const LOOKS: Palette[] = [
  { h: '#6b3f1d', s: '#f2b98c', c: '#e5484d', l: '#3b3b6d' },
  { h: '#f2c12e', s: '#c98a5c', c: '#2fa36b', l: '#5a2d82' },
  { h: '#2d2d3a', s: '#ffd9b3', c: '#2f7fe5', l: '#7a3b2e' },
  { h: '#c2410c', s: '#a9714b', c: '#8b5cf6', l: '#1f5f4a' },
];

export type Mood = 'neutral' | 'happy' | 'villain';
const SHAPES: Record<Mood, readonly string[]> = { neutral: NEUTRAL, happy: HAPPY, villain: VILLAIN };

/** Personaje numero `index` (los colores se repiten si hay mas sospechosos que aspectos). */
export function suspect(index: number, mood: Mood = 'neutral'): Sprite {
  const look = LOOKS[((index % LOOKS.length) + LOOKS.length) % LOOKS.length];
  return { rows: SHAPES[mood], palette: { ...look, k: INK, e: INK, m: '#8a2433', x: '#7c1d6f' } };
}

export const STAR: Sprite = {
  rows: ['....y....', '...yyy...', '...yyy...', 'yyyyyyyyy', '.yyyyyyy.', '..yyyyy..', '..yyyyy..', '.yyy.yyy.', '.yy...yy.'],
  palette: { y: '#ffcf33' },
};

export const MAGNIFIER: Sprite = {
  rows: ['..kkkk....', '.kwwwwk...', 'kwbbwwwk..', 'kwbwwwwk..', 'kwwwwwwk..', 'kwwwwwwk..', '.kwwwwk...', '..kkkkkk..', '......kkk.', '.......kkk'],
  palette: { k: INK, w: '#bfe9ff', b: '#ffffff' },
};
