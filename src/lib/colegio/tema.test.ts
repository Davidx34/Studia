import { describe, expect, it } from 'vitest';
import { contraste, estilosColegio, legibleConBlanco } from './tema';

describe('ambientacion del colegio', () => {
  it('usa el azul y el rojo de NES', () => {
    const css = estilosColegio({ color: '#004890', color_secundario: '#c81018' });
    expect(css).toContain('--c-primary: 0 72 144');
    expect(css).toContain('#c81018');
  });

  it('sin color o con un valor que no es un color no inserta nada', () => {
    expect(estilosColegio(null)).toBe('');
    expect(estilosColegio({ color: null, color_secundario: null })).toBe('');
    expect(estilosColegio({ color: 'red;} body{display:none', color_secundario: null })).toBe('');
    expect(estilosColegio({ color: '#004890', color_secundario: '}*{' })).not.toContain('}*{');
  });

  it('un color claro se oscurece hasta que el texto blanco se lea', () => {
    expect(contraste(legibleConBlanco([255, 230, 0]), [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
  });
});
