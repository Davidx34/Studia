import { describe, expect, it } from 'vitest';
import { contributeToGlobal, errorCounts, sharedConcepts } from './global';

const concept = (name: string, kind: string, definition = 'texto del material') => ({ key: name.toLowerCase(), name, kind, definition, formula: '', unit: '', importance: 3, mentions: 1, sources: [] });

describe('memoria global', () => {
  it('solo salen nombres cortos de conceptos: ni personas, ni ejemplos, ni definiciones, ni correos', () => {
    const graph = { concepts: [concept('Evaporación', 'concepto'), concept('Juana Pérez', 'persona'), concept('La tarea de Luis', 'ejemplo'), concept('profe@colegio.co', 'concepto'), concept('una frase copiada del material que es demasiado larga para ser nombre', 'concepto')], edges: [] };
    expect(sharedConcepts(graph as any)).toEqual([{ key: 'evaporación', name: 'Evaporación' }]);
  });

  it('de los errores solo salen categorias y conteos', () => {
    expect(errorCounts(['[profesor] Está duplicada, lo vio Ana', 'Pregunta duplicada', '[validador de forma] x'])).toEqual({ duplicada: 2 });
  });

  it('un fallo al aportar no lanza', async () => {
    await expect(contributeToGlobal({ from: () => { throw new Error('sin tabla'); } }, 'c1')).resolves.toBeUndefined();
  });
});
