import { describe, expect, it } from 'vitest';
import { ajustarNiveles, efectiva, problemas, type Ajustes } from './ajustes';

describe('efectiva', () => {
  it('sube una perdida hasta la recuperacion, sin pasar del maximo', () => {
    expect(efectiva(40, 90, 60, 60)).toBe(60);
    expect(efectiva(40, 90, 60, 100)).toBe(90);
    expect(efectiva(40, 55, 60, 60)).toBe(55);
  });
  it('nunca baja la nota ni toca una aprobada', () => {
    expect(efectiva(50, 30, 60, 60)).toBe(50);
    expect(efectiva(70, 100, 60, 100)).toBe(70);
    expect(efectiva(null, 80, 60, 60)).toBeNull();
    expect(efectiva(40, null, 60, 60)).toBe(40);
  });
});

const base: Ajustes = {
  puede_editar: true, nombre: 'Colegio', lema: '', color: null, logo_url: null, foto_url: null,
  nota_aprobacion: 60, max_reprobadas: 2, umbral_citacion: 3, recuperacion_maxima: 60,
  niveles: [{ orden: 1, nombre: 'Bajo', sigla: 'DB', desde: 1 }, { orden: 2, nombre: 'Básico', sigla: 'DBs', desde: 60 }, { orden: 3, nombre: 'Alto', sigla: 'DA', desde: 80 }],
  componentes: [{ id: 'a', nombre: 'Saber', peso: 90 }, { id: 'b', nombre: 'Ser', peso: 10 }],
  periodos: [{ id: 'p', nombre: 'P1', peso: 50, cerrado: false, registro_desde: null, registro_hasta: null }, { id: 'q', nombre: 'P2', peso: 50, cerrado: false, registro_desde: '2026-03-01', registro_hasta: '2026-03-31' }],
};
const escala = { min: 1, max: 100 };

describe('ajustes', () => {
  it('lo correcto no tiene problemas', () => {
    expect(problemas(base, escala)).toEqual([]);
  });
  it('al subir la nota de aprobacion, el segundo nivel la sigue', () => {
    const a = ajustarNiveles({ ...base, nota_aprobacion: 70 }, 1);
    expect(a.niveles.map((n) => n.desde)).toEqual([1, 70, 80]);
    expect(problemas(a, escala)).toEqual([]);
    expect(problemas(ajustarNiveles({ ...base, nota_aprobacion: 85 }, 1), escala).length).toBeGreaterThan(0);
  });
  it('explica porcentajes que no suman 100 y plazos invertidos', () => {
    const mal = { ...base, componentes: [{ id: 'a', nombre: 'Saber', peso: 80 }], periodos: [{ ...base.periodos[1], peso: 100, registro_desde: '2026-04-02', registro_hasta: '2026-04-01' }] };
    expect(problemas(mal, escala)).toEqual(['Los componentes suman 80 %: deben sumar 100 %.', 'Un plazo termina antes de empezar.']);
    expect(problemas({ ...base, logo_url: 'javascript:alert(1)' }, escala)).toEqual(['Las direcciones de imágenes deben empezar por https://']);
  });
});
