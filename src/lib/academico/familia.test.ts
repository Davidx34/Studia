import { describe, expect, it } from 'vitest';
import { avanceClase, mensajeFamilia, porcentajeAsistencia } from './familia';

describe('avanceClase', () => {
  it('cuenta completados y promedia solo lo intentado', () => {
    expect(avanceClase([{ titulo: 'a', puntaje: 100, completado: true }, { titulo: 'b', puntaje: 51, completado: false }, { titulo: 'c', puntaje: null, completado: false }])).toEqual({ total: 3, completados: 1, promedio: 76 });
    expect(avanceClase([{ titulo: 'c', puntaje: null, completado: false }]).promedio).toBeNull();
  });
});

describe('porcentajeAsistencia', () => {
  it('cuenta el retardo como asistencia y redondea', () => {
    expect(porcentajeAsistencia({ clases: 40, asistio: 34, falto: 3, retardo: 2, evasion: 1, sin_justificar: 2 })).toBe(90);
    expect(porcentajeAsistencia({ clases: 3, asistio: 2, falto: 1, retardo: 0, evasion: 0, sin_justificar: 1 })).toBe(67);
  });
  it('sin clases registradas no inventa un porcentaje', () => {
    expect(porcentajeAsistencia({ clases: 0, asistio: 0, falto: 0, retardo: 0, evasion: 0, sin_justificar: 0 })).toBeNull();
  });
});

describe('mensajeFamilia', () => {
  it('traduce los errores conocidos y no filtra los desconocidos', () => {
    expect(mensajeFamilia(new Error('demasiadas'))).toContain('5 solicitudes');
    expect(mensajeFamilia(new Error('sin_permiso'))).toContain('acceso');
    expect(mensajeFamilia(new Error('select * from escolar.pqr'))).toBe('No se pudo completar. Revisa tu conexión e intenta de nuevo.');
  });
});
