import { describe, expect, it } from 'vitest';
import { mensajeInclusion, NOMBRE_TIPO_AJUSTE, resumenAjustes, TIPOS_AJUSTE } from './inclusion';

describe('inclusion', () => {
  it('resume los ajustes con el nombre legible del tipo', () => {
    expect(resumenAjustes([{ tipo: 'tiempo', descripcion: '50 % más en evaluaciones' }, { tipo: 'ubicacion', descripcion: 'Al frente' }])).toBe('Tiempo: 50 % más en evaluaciones · Ubicación en el aula: Al frente');
    expect(resumenAjustes([])).toBe('');
  });
  it('todos los tipos tienen nombre', () => {
    expect(TIPOS_AJUSTE).toHaveLength(8);
    for (const t of TIPOS_AJUSTE) expect(NOMBRE_TIPO_AJUSTE[t].length).toBeGreaterThan(2);
  });
  it('traduce errores conocidos y no filtra los desconocidos', () => {
    expect(mensajeInclusion(new Error('sin_permiso'))).toContain('rol');
    expect(mensajeInclusion(new Error('relation escolar.ajuste_inclusion'))).toContain('No se pudo guardar');
  });
});
