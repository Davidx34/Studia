import { describe, expect, it } from 'vitest';
import { faltantes, type Reporte } from './observador';

const completo: Reporte = { nivel: 1, ocurrida_en: '2026-11-30T10:00', tipos: ['t'], consecuencias: [], estudiantes: ['e'], relato: 'Interrumpió la clase varias veces.', privada: false };

describe('faltantes de un reporte', () => {
  it('nada cuando esta completo (las consecuencias son opcionales)', () => {
    expect(faltantes(completo)).toEqual([]);
  });
  it('nombra cada cosa que falta', () => {
    expect(faltantes({ nivel: 0, ocurrida_en: '', tipos: [], consecuencias: [], estudiantes: [], relato: '  corto  ', privada: false })).toEqual([
      'fecha y hora', 'nivel del caso', 'tipo de falta', 'estudiantes implicados', 'relato de los hechos',
    ]);
  });
});
