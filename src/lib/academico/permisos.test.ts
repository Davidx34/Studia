import { describe, expect, it } from 'vitest';
import { mensajePermisos, rangoFechas, resumenAutorizacion } from './permisos';

describe('permisos', () => {
  it('muestra un dia o un rango', () => {
    const f = (d: string) => d.slice(5);
    expect(rangoFechas('2026-12-03', '2026-12-03', f)).toBe('12-03');
    expect(rangoFechas('2026-12-03', '2026-12-05', f)).toBe('del 12-03 al 12-05');
  });
  it('cuenta autorizaciones y los que faltan', () => {
    expect(resumenAutorizacion(22, [{ acepta: true }, { acepta: true }, { acepta: false }])).toEqual({ si: 2, no: 1, faltan: 19 });
    expect(resumenAutorizacion(1, [{ acepta: true }, { acepta: true }]).faltan).toBe(0);
  });
  it('traduce errores conocidos y oculta los desconocidos', () => {
    expect(mensajePermisos(new Error('plazo_vencido'))).toContain('venció');
    expect(mensajePermisos(new Error('syntax error'))).toContain('No se pudo completar');
  });
});
