import { describe, expect, it } from 'vitest';
import { askedElsewhereBlock, dropRepeatedAcrossModules, loadSiblingQuestions, MIN_PER_MODULE } from './classroomBank';

// Enunciados reales de la clase de prueba del 2026-12-03.
const tf = (q: string, ok: boolean) => ({ type: 'true_false', q, ok });
const other = [tf('El ciclo del agua tiene un punto de inicio y un final claramente definidos.', false), tf('La condensación ocurre cuando el vapor sube, se enfría y forma gotas diminutas.', true)];
const copies = [tf('El ciclo del agua tiene un punto de inicio y un final claramente definidos.', false), tf('La condensación ocurre cuando el vapor sube, se enfría y forma gotas diminutas.', true)];
const fresh = (n: number) => ['La nieve es una forma de precipitación.', 'Los ríos reciben agua de escorrentía.', 'Las hojas liberan vapor.', 'El Sol aporta calor a los lagos.', 'Las aguas subterráneas están bajo el suelo.', 'La niebla está formada por gotas.'].slice(0, n).map((q) => tf(q, true));

describe('preguntas repetidas entre módulos', () => {
  it('descarta las copias de otros módulos cuando queda lo suficiente para una lección', () => {
    const r = dropRepeatedAcrossModules([...copies, ...fresh(5)], other);
    expect(r.dropped).toHaveLength(2);
    expect(r.kept).toEqual(fresh(5));
  });

  it('con poco material conserva solo las copias necesarias para llegar al mínimo', () => {
    const r = dropRepeatedAcrossModules([...copies, ...fresh(4)], other);
    expect(r.kept).toHaveLength(MIN_PER_MODULE);
    expect(r.dropped).toHaveLength(1);
    expect(dropRepeatedAcrossModules(copies, other, MIN_PER_MODULE).kept).toHaveLength(0);
  });

  it('le dice a la IA lo que ya se pregunta, sin minijuegos, y no pone bloque si no hay nada', () => {
    const block = askedElsewhereBlock([...other, { type: 'el_descifrador', q: 'Descifra la palabra clave' }]);
    expect(block).toContain(other[0].q);
    expect(block).not.toContain('Descifra');
    expect(askedElsewhereBlock([])).toBe('');
  });

  it('lee solo los otros módulos de la clase y ante un fallo devuelve vacío', async () => {
    let asked: string[] = [];
    const db = { from: () => ({ select: () => ({ eq: async () => ({ data: [{ id: 'm1' }, { id: 'm2' }], error: null }) }) }) };
    const bank = { from: () => ({ select: () => ({ in: (_c: string, ids: string[]) => ((asked = ids), { order: () => ({ limit: async () => ({ data: other, error: null }) }) }) }) }) };
    expect(await loadSiblingQuestions(db, bank, 'c1', 'm1')).toEqual(other);
    expect(asked).toEqual(['m2']);
    expect(await loadSiblingQuestions(db, {}, 'c1', 'm1')).toEqual([]);
    expect(await loadSiblingQuestions(db, bank, null, 'm1')).toEqual([]);
  });
});
