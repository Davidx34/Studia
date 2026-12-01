import { describe, expect, it } from 'vitest';
import { contar, hoyColombia, motivoSugerido, fechaCorta } from './asistencia';

describe('asistencia', () => {
  it('cuenta por estado', () => {
    expect(contar(['asistio', 'falto', 'falto', 'retardo'])).toEqual({ asistio: 1, falto: 2, retardo: 1, evasion: 0 });
  });
  it('arma el motivo sin las categorias en cero y con singulares', () => {
    expect(motivoSugerido({ novedades: 3, faltas: 2, retardos: 0, evasiones: 1 })).toBe('3 novedades de asistencia sin justificar: 2 faltas, 1 evasión.');
    expect(motivoSugerido({ novedades: 1, faltas: 0, retardos: 1, evasiones: 0 })).toBe('1 novedad de asistencia sin justificar: 1 retardo.');
  });
  it('«hoy» es el de Colombia, no el del reloj universal', () => {
    expect(hoyColombia(new Date('2026-11-30T03:00:00Z'))).toBe('2026-11-29');
    expect(hoyColombia(new Date('2026-11-30T12:00:00Z'))).toBe('2026-11-30');
  });
  it('una fecha sin hora no se corre de dia', () => {
    expect(fechaCorta('2026-03-01')).toMatch(/^1\b.*2026$/);
  });
});
