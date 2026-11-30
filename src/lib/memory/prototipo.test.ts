// Fallo real (2026-11-30): un concepto «Constructores» tiene la clave «constructor», que un objeto comun ya trae de fabrica; la construccion de la memoria entera reventaba.
import { describe, it, expect } from 'vitest';
import { breakCycles, buildIndex, searchConcepts, studyOrder } from './graph';
import { mergeGraphs } from './merge';
import { assessCoverage } from './sufficiency';
import { normalizeKey, words } from './text';
import type { Concept, Edge, Graph } from './types';

const TRICKY = ['Constructores', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'];
const concept = (name: string): Concept => ({ key: normalizeKey(name), name, kind: 'concepto', definition: `Definición de ${name}.`, formula: '', unit: '', importance: 3, mentions: 1, sources: [{ materialId: 'm1', chunks: [0] }] });
const graph = (names: string[]): Graph => ({
  concepts: names.map(concept),
  edges: names.slice(1).map((n): Edge => ({ from: normalizeKey(n), to: normalizeKey(names[0]), relation: 'requiere', weight: 1 })),
});

describe('nombres que coinciden con propiedades de JavaScript', () => {
  it('la palabra «constructor» no se toma por palabra vacia', () => {
    expect(words('el constructor')).toEqual(['constructor']);
    expect(normalizeKey('Constructores')).toBe('constructor');
  });
  for (const name of TRICKY) {
    it(`«${name}» no rompe el orden, la fusion, la busqueda ni la suficiencia`, () => {
      const g = graph([name, 'pirámide', 'faraón']);
      const keys = g.concepts.map((c) => c.key);
      expect(studyOrder(keys, g.edges).order).toHaveLength(3);
      expect(studyOrder([normalizeKey(name), 'otro'], []).order).toHaveLength(2);
      expect(breakCycles(keys, g.edges).removed).toEqual([]);
      const merged = mergeGraphs([{ materialId: 'm1', graph: g }, { materialId: 'm2', graph: g }]).graph;
      expect(merged.concepts).toHaveLength(3);
      expect(searchConcepts(buildIndex(g.concepts), name, 1)[0]?.key).toBe(normalizeKey(name));
      expect(assessCoverage([{ term: name, essential: true }], g).verdict).toBe('sufficient');
    });
  }
  it('un requisito que se llama «constructor» y no esta en la memoria no «aparece» por arte de magia', () => {
    expect(assessCoverage([{ term: 'constructor', essential: true }], graph(['pirámide'])).verdict).toBe('insufficient');
  });
});
