// Ejemplos inventados (el repositorio es publico) con la forma de los casos hallados en el banco: lo que se repetia y lo que se parece mucho pero NO es lo mismo.
import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { answerText, bankReferences, dropRepeated, repeatReason, repeatedSummary, sameAnswer } from './repeated';

const mc = (q: string, right: string, extra: Record<string, unknown> = {}) => ({ type: 'multiple_choice', q, opts: [`A. ${right}`, 'B. otra cosa', 'C. ninguna', 'D. todas'], ok: 0, ...extra });
const fill = (q: string, answer: string, extra: Record<string, unknown> = {}) => ({ type: 'fill_blank', q, answers: [answer], ...extra });
const tf = (q: string, ok: boolean, extra: Record<string, unknown> = {}) => ({ type: 'true_false', q, ok, ...extra });
const match = (...terms: string[]) => ({ type: 'match', q: 'Conecta cada concepto con su definición:', pairs: terms.map((term) => ({ term, def: `definición de ${term}` })) });

const CITA = 'La mitocondria produce la mayor parte de la energía química que la célula utiliza';

describe('respuesta correcta', () => {
  it('se lee segun el tipo, sin la letra de la opcion', () => {
    expect(answerText(mc('p', 'La planta crece'))).toBe('La planta crece');
    expect(answerText(tf('p', false))).toBe('falso');
    expect(answerText(fill('p', 'ósmosis'))).toBe('ósmosis');
    expect(answerText({ type: 'short_answer', keywords: ['raíz', 'tallo'] })).toBe('raíz tallo');
    expect(answerText({ type: 'multiple_choice', opts: ['A. x'] })).toBe('');
  });
  it('una respuesta contenida en la otra cuenta como la misma', () => {
    expect(sameAnswer(fill('p', 'mitocondria'), mc('p', 'Ocurre dentro de la mitocondria de la célula'))).toBe(true);
  });
  it('1 y -1 NO son la misma respuesta; $-1$ y -1 si', () => {
    expect(sameAnswer(mc('p', '1'), mc('p', '$-1$'))).toBe(false);
    expect(sameAnswer(mc('p', '$-1$'), mc('p', '-1'))).toBe(true);
  });
});

describe('repetidas', () => {
  it('mismo enunciado, aunque cambie la puntuacion', () => {
    expect(repeatReason(tf('Las arañas pertenecen a la clase de los arácnidos.', true), tf('Las arañas pertenecen a la clase de los arácnidos', true))).toBe('enunciado');
  });
  it('misma respuesta y enunciado parecido', () => {
    const a = mc('Si la temperatura del ambiente aumenta mientras se mantienen constantes la humedad y la luz, ¿qué ocurre con la transpiración de la planta?', 'Aumenta la transpiración');
    const b = mc('Si la temperatura del ambiente aumenta manteniendo constantes la humedad y la luz, ¿qué sucede con la transpiración de la planta?', 'La transpiración de la planta aumenta');
    expect(repeatReason(b, a)).toBe('respuesta_y_enunciado');
  });
  it('enunciados muy distintos, misma cita y misma respuesta', () => {
    const a = mc('¿Qué aporta este orgánulo al funcionamiento celular?', 'Produce la energía química que utiliza la célula', { evidence: CITA });
    const b = mc('Según el texto, ¿cuál es el papel principal de la mitocondria?', 'Produce la energía química que utiliza la célula', { evidence: CITA });
    expect(repeatReason(b, a)).toBe('respuesta_y_cita');
  });
  it('emparejar con los mismos conceptos en otro orden', () => {
    expect(repeatReason(match('Núcleo', 'Ribosoma', 'Vacuola', 'Membrana'), match('Membrana', 'Vacuola', 'Núcleo', 'Ribosoma'))).toBe('parejas');
  });
});

describe('parecidas que NO son repetidas', () => {
  const carga = (de: string) => `En un átomo neutro del modelo descrito en el material, ¿cuál es el valor de la carga relativa de cada ${de} que lo compone?`;
  it('mismo molde, respuestas 1 y -1', () => {
    expect(repeatReason(mc(carga('electrón'), '$-1$'), mc(carga('protón'), '1'))).toBeNull();
  });
  it('cambia una palabra y con ella la respuesta', () => {
    expect(repeatReason(fill('Si una célula se sumerge en una solución hipotónica, la célula tiende a ___', 'hincharse'), fill('Si una célula se sumerge en una solución hipertónica, la célula tiende a ___', 'encogerse'))).toBeNull();
  });
  it('las mismas palabras con cifras distintas son otro ejercicio', () => {
    const a = fill('Si una bacteria se divide cada 2 horas y hay 100, al cabo de un ciclo habrá ___', '200');
    const b = fill('Si una bacteria se divide cada 5 horas y hay 100, al cabo de un ciclo habrá ___', '200');
    expect(repeatReason(b, a)).toBeNull();
  });
  it('verdadero y falso sobre un texto casi igual', () => {
    expect(repeatReason(tf('La fotosíntesis de las plantas verdes libera oxígeno al ambiente', true), tf('La fotosíntesis de las plantas verdes libera nitrógeno al ambiente', false))).toBeNull();
  });
  it('dos afirmaciones verdaderas distintas apoyadas en la misma cita', () => {
    const e = { evidence: CITA };
    expect(repeatReason(tf('Este orgánulo produce energía', true, e), tf('La célula utiliza energía química', true, e))).toBeNull();
  });
  it('emparejar que comparte solo 2 de 3 conceptos', () => {
    expect(repeatReason(match('Núcleo celular', 'Pared celular', 'Citoplasma'), match('Núcleo celular', 'Pared celular', 'Cloroplasto'))).toBeNull();
  });
  it('los minijuegos no se comparan', () => {
    const game = { type: 'minigame', q: 'Juega y aprende' };
    expect(repeatReason(game, game)).toBeNull();
  });
});

describe('dropRepeated', () => {
  const q1 = fill('El paso de agua a través de una membrana semipermeable se llama ___', 'ósmosis');
  const q2 = fill('El orgánulo donde ocurre la fotosíntesis es el ___', 'cloroplasto');

  it('quita las repetidas de la tanda (gana la primera) y las del banco', () => {
    const r = dropRepeated([q1, { ...q1 }, q2], [{ ...q2 }]);
    expect(r.kept).toEqual([q1]);
    expect(r.dropped.map((d) => d.against)).toEqual(['tanda', 'banco']);
    expect(repeatedSummary(r.dropped)).toEqual({ 'tanda:enunciado': 1, 'banco:enunciado': 1 });
  });
  it('el banco compara con lo servible y lo rechazado, no con tipos que la clase ya no permite', () => {
    const rows = [
      { ...q1, review_status: 'rejected' },
      { ...mc('p', 'x'), review_status: 'approved' },
      { ...match('a', 'b'), review_status: 'approved' },
    ];
    expect(bankReferences(rows, new Set(['multiple_choice'])).map((r) => r.type)).toEqual(['fill_blank', 'multiple_choice']);
  });
});

describe('cableado', () => {
  const read = (rel: string) => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
  it('las dos rutas de generacion filtran despues de las otras compuertas y antes de guardar', () => {
    for (const file of ['src/app/api/generate-questions/route.ts', 'src/lib/questions/regeneratePool.ts']) {
      const src = read(file);
      const call = src.indexOf('= dropRepeated(');
      expect(call).toBeGreaterThan(src.indexOf('gateEvidence(structurallyValid'));
      expect(call).toBeLessThan(src.lastIndexOf('.insert(rows)'));
    }
  });
});
