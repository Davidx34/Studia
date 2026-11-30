import { describe, it, expect } from 'vitest';
import { listeningMinutes, speakMath, splitSentences, spokenText, toSections } from './speech';

describe('formulas en palabras', () => {
  it('fracciones, potencias, subindices, griegas y comparaciones', () => {
    expect(speakMath('\\frac{\\alpha K}{p_x}')).toBe('alfa K sobre p sub x');
    expect(speakMath('x^2 + y^{3} = 10')).toBe('x al cuadrado más y al cubo igual a 10');
    expect(speakMath('x^* \\geq 0')).toBe('x estrella mayor o igual que 0');
    expect(speakMath('p_x \\cdot x + p_y \\cdot y \\leq W')).toBe('p sub x por x más p sub y por y menor o igual que W');
    expect(speakMath('\\sqrt{x - 1}')).toBe('raíz de x menos 1');
  });
  it('REGRESION: una formula larga «por casos» no se parte por la mitad', () => {
    const cases = '$$x^* = \\begin{cases} 0 & \\text{si } p_x > p_y \\\\ \\frac{W}{p_x} & \\text{si } p_x < p_y \\\\ \\frac{W}{p_x + p_y} & \\text{si } p_x = p_y \\\\ \\frac{W}{2 p_x} & \\text{en otro caso} \\end{cases}$$';
    const parts = splitSentences(`Las demandas ordinarias del consumidor en este ejemplo tan largo son las siguientes: ${cases} y con eso terminamos la explicación de las demandas.`);
    expect(parts.some((p) => p.includes(cases))).toBe(true);
    expect(speakMath(cases.slice(2, -2))).not.toMatch(/[\\{}]/);
  });
  it('no quedan barras ni llaves', () => {
    expect(speakMath('\\left( \\dfrac{\\partial U}{\\partial x} \\right)_{i} \\quad \\comandoraro{z}')).not.toMatch(/[\\{}]/);
  });
  it('REGRESION: los precios no son formulas, escritos como \\$ o sueltos', () => {
    const [s] = toSections([{ content: 'El precio es \\$1. Con $$W = \\$800$$ compras. Valen $20 y $40 pesos.' }]);
    expect(s.sentences.map((x) => x.spoken).join(' ')).toBe('El precio es $1. Con W igual a $800 compras. Valen $20 y $40 pesos.');
  });
  it('dentro de una frase solo cambia la formula', () => {
    expect(spokenText('La demanda es $x^* = \\frac{W}{2}$, según el **modelo**.')).toBe('La demanda es x estrella igual a W sobre 2, según el modelo.');
  });
});

describe('frases', () => {
  it('parte en el punto, no en los decimales ni dentro de una formula', () => {
    expect(splitSentences('Cuesta 3.5 pesos. Sube a $a. B$ luego. ¿Y ahora? Fin.')).toEqual(['Cuesta 3.5 pesos.', 'Sube a $a. B$ luego.', '¿Y ahora?', 'Fin.']);
  });
  it('las muy largas se cortan en una pausa, sin perder texto', () => {
    const long = `${'palabra corta, '.repeat(40)}fin`;
    const parts = splitSentences(long);
    expect(parts.length).toBeGreaterThan(1);
    expect(Math.max(...parts.map((p) => p.length))).toBeLessThanOrEqual(220);
    expect(parts.join(' ')).toBe(long);
  });
});

describe('secciones', () => {
  it('toma el titulo, une lineas partidas y limpia el formato', () => {
    const [s] = toSections([{ content: '[Sección: Costos]\n## Costo fijo\nEl costo fijo no\ncambia con la producción.\n\n- Es **constante**.\n| A | B |\n|---|---|\n| 1 | 2 |\n\n12\n' }]);
    expect(s.title).toBe('Costos');
    expect(s.sentences.map((x) => x.spoken)).toEqual(['Costo fijo', 'El costo fijo no cambia con la producción.', 'Es constante.', 'A, B', '1, 2']);
  });
  it('REGRESION: lo que un fragmento repite del anterior suena una sola vez', () => {
    const sections = toSections([
      { content: '[Sección: Agua]\nEl Sol calienta el mar. El agua se evapora.' },
      { content: '[Sección: Agua]\nEl agua se evapora. Luego forma nubes.' },
      { content: '[Sección: Lluvia]\nLuego forma nubes. Cae la lluvia.' },
    ]);
    expect(sections.map((s) => [s.title, s.sentences.map((x) => x.text)])).toEqual([
      ['Agua', ['El Sol calienta el mar.', 'El agua se evapora.', 'Luego forma nubes.']],
      ['Lluvia', ['Cae la lluvia.']],
    ]);
  });
  it('sin texto util no hay secciones', () => {
    expect(toSections([{ content: '---\n\n12\n![x](y.png)' }])).toEqual([]);
    expect(toSections([])).toEqual([]);
  });
  it('calcula minutos segun la velocidad', () => {
    const sections = toSections([{ content: 'palabra '.repeat(600) }]);
    expect(listeningMinutes(sections, 1)).toBe(4);
    expect(listeningMinutes(sections, 2)).toBe(2);
  });
});
