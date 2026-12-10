// Ambientacion por colegio: de sus dos colores salen las variables CSS que usan las pantallas (.theme-scope y .soi).

export interface Colegio {
  id: string;
  nombre: string;
  lema: string | null;
  logo_url: string | null;
  color: string | null;
  color_secundario: string | null;
}

type Rgb = [number, number, number];

const HEX = /^#[0-9a-fA-F]{6}$/;
const aRgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const mezclar = (a: Rgb, b: Rgb, parte: number): Rgb => a.map((v, i) => Math.round(v + (b[i] - v) * parte)) as Rgb;

const luz = (c: Rgb) => {
  const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contraste = (a: Rgb, b: Rgb) => {
  const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
};

const BLANCO: Rgb = [255, 255, 255];
const NEGRO: Rgb = [0, 0, 0];

/** El color del colegio, oscurecido lo necesario para que el texto blanco encima se lea (4.5:1). */
export function legibleConBlanco(c: Rgb): Rgb {
  let out = c;
  while (contraste(out, BLANCO) < 4.5) out = mezclar(out, NEGRO, 0.1);
  return out;
}

/** CSS del colegio. Vacio si no tiene un color valido (nunca se inserta texto sin validar en la hoja de estilos). */
export function estilosColegio(c: Pick<Colegio, 'color' | 'color_secundario'> | null): string {
  if (!c?.color || !HEX.test(c.color)) return '';
  const base = legibleConBlanco(aRgb(c.color));
  const claro = mezclar(base, BLANCO, 0.6);
  const v = (x: Rgb) => x.join(' ');
  const franja = c.color_secundario && HEX.test(c.color_secundario) ? c.color_secundario : c.color;
  const lateral = `--c-side: ${v(mezclar(base, NEGRO, 0.5))}; --c-side-fg: 214 226 244; --c-side-strong: 255 255 255; --c-side-on: ${v(base)};`;
  return [
    `html body .theme-scope:not(.soi) { --c-primary: ${v(base)}; --c-primary-text: ${v(claro)}; --c-on-primary: 255 255 255; --c-ring: ${v(claro)}; }`,
    `html[data-theme="light"] body .theme-scope:not(.soi) { --c-primary-text: ${v(base)}; --c-ring: ${v(base)}; }`,
    `html body .theme-scope.soi { --c-primary: ${v(base)}; --c-primary-text: ${v(base)}; --c-ring: ${v(base)}; --c-cat1: ${v(base)}; ${lateral} }`,
    `html[data-theme="dark"][data-theme-elegido] body .theme-scope.soi { --c-primary-text: ${v(claro)}; --c-ring: ${v(claro)}; --c-cat1: ${v(claro)}; }`,
    `.theme-scope header.sticky { border-bottom: 3px solid ${franja}; }`,
  ].join('\n');
}
