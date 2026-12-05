import { describe, expect, it } from 'vitest';
import { repeatReason, sameAnswer } from './repeated';

const mc = (q: string, opt: string) => ({ type: 'multiple_choice', q, opts: [opt], ok: 0 });
const GOB = 'El rector, el Consejo Directivo y el Consejo Académico';

describe('cifras que no distinguen una pregunta', () => {
  it('citar la norma en una sola de las dos no impide ver la repetida', () => {
    const a = mc('¿Cuáles son las tres instancias que forman el gobierno escolar según el material?', GOB);
    const b = mc('¿Cuáles son las tres instancias que forman el gobierno escolar según la Ley de Educación de Colombia (Ley 115 de 1994)?', GOB);
    expect(repeatReason(a, b)).toBe('respuesta_y_enunciado');
  });

  it('dos normas o artículos distintos siguen siendo preguntas distintas', () => {
    const a = mc('¿Qué derecho fundamental protege el artículo 11 de la Constitución colombiana?', 'La vida');
    const b = mc('¿Qué derecho fundamental protege el artículo 12 de la Constitución colombiana?', 'La vida');
    expect(repeatReason(a, b)).toBeNull();
  });

  it('«aproximadamente» no cambia la respuesta, pero otra cifra sí', () => {
    expect(sameAnswer(mc('x', 'Aproximadamente 6 °C'), mc('y', '6 °C'))).toBe(true);
    expect(sameAnswer(mc('x', 'Aproximadamente 6 °C'), mc('y', '12 °C'))).toBe(false);
  });
});
