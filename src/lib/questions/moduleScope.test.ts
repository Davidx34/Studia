import { describe, expect, it } from 'vitest';
import { generatorScopeBlock, judgeScopeBlock, loadModuleScope } from './moduleScope';
import { buildGenerationPrompt, resolveConfig } from './generationConfig';

const MODULES = [
  { id: 'm1', title: 'Gobierno escolar', description: 'Personero y consejo', topic_keywords: ['personero'], classroom_id: 'c' },
  { id: 'm2', title: 'Ciudadanía en Atenas' },
];
const db = {
  from: () => ({
    select: () => ({
      eq: (col: string, v: string) => ({
        single: async () => ({ data: MODULES.find((m) => m.id === v), error: null }),
        order: async () => ({ data: MODULES, error: null }),
      }),
    }),
  }),
};

describe('alcance del módulo', () => {
  it('reúne título, descripción, palabras clave y los otros módulos (sin el propio)', async () => {
    expect(await loadModuleScope(db, 'm1')).toEqual({ title: 'Gobierno escolar', description: 'Personero y consejo', keywords: ['personero'], others: ['Ciudadanía en Atenas'] });
  });

  it('si la lectura falla devuelve null y no agrega nada a los prompts', async () => {
    const broken = { from: () => { throw new Error('sin red'); } };
    expect(await loadModuleScope(broken, 'm1')).toBeNull();
    expect(generatorScopeBlock(null)).toBe('');
    expect(judgeScopeBlock(null)).toBe('');
  });

  it('el juez manda lo ajeno a revisión y el generador recibe el alcance en el prompt', async () => {
    const scope = await loadModuleScope(db, 'm1');
    expect(judgeScopeBlock(scope)).toContain('Ajena al módulo:');
    expect(judgeScopeBlock(scope)).toContain('da "review"');
    const built = buildGenerationPrompt({ config: resolveConfig(null), moduleTitle: 'Gobierno escolar', scopeBlock: generatorScopeBlock(scope), context: 'texto', classicCount: 3, minigames: [] });
    expect(built.prompt).toContain('Descripción: Personero y consejo');
    expect(built.prompt).toContain('- Ciudadanía en Atenas');
  });
});
