import { describe, expect, it } from 'vitest';
import { alcanceCoordinador, areasExistentes, mensajeAreas } from './areas';

describe('areas', () => {
  it('lista las areas existentes sin repetir y ordenadas', () => {
    expect(areasExistentes({ asignaturas: [{ id: '1', nombre: 'a', area: 'Matemáticas' }, { id: '2', nombre: 'b', area: null }, { id: '3', nombre: 'c', area: 'Humanidades' }, { id: '4', nombre: 'd', area: 'Matemáticas' }] })).toEqual(['Humanidades', 'Matemáticas']);
  });
  it('describe el alcance', () => {
    expect(alcanceCoordinador([])).toBe('Todas las áreas');
    expect(alcanceCoordinador(['Humanidades', 'Artes'])).toBe('Humanidades, Artes');
  });
  it('traduce errores conocidos y oculta los desconocidos', () => {
    expect(mensajeAreas(new Error('sin_permiso'))).toContain('rectoría');
    expect(mensajeAreas(new Error('boom'))).toContain('No se pudo guardar');
  });
});
