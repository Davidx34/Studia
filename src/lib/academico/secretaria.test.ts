import { describe, expect, it } from 'vitest';
import { folio, mensajeSecretaria, textoCertificado, tiposPosibles, type DatosCertificado } from './secretaria';

const datos: DatosCertificado = { estudiante: 'Ana Ruiz', documento: '123', grado: 7, letra: 'C', anio: 2026, institucion: 'Colegio', desde: null, retiro_en: '2026-11-03T15:00:00Z', periodos: [] };
const f = (d: string) => d;

describe('secretaria', () => {
  it('el folio lleva el año y el consecutivo con ceros', () => {
    expect(folio({ anio: 2026, consecutivo: 7 })).toBe('2026-0007');
    expect(folio({ anio: 2026, consecutivo: 12345 })).toBe('2026-12345');
  });
  it('solo ofrece los documentos que corresponden a la matricula', () => {
    expect(tiposPosibles('activa')).toEqual(['estudio', 'notas']);
    expect(tiposPosibles('retirada')).toEqual(['retiro']);
  });
  it('redacta segun el tipo y omite el documento si no esta registrado', () => {
    expect(textoCertificado({ tipo: 'estudio', datos }, f)).toBe('Que Ana Ruiz, identificado(a) con documento 123, se encuentra con matrícula activa en grado 7.º, grupo C, año lectivo 2026.');
    expect(textoCertificado({ tipo: 'estudio', datos: { ...datos, documento: null } }, f)).toBe('Que Ana Ruiz se encuentra con matrícula activa en grado 7.º, grupo C, año lectivo 2026.');
    expect(textoCertificado({ tipo: 'retiro', datos }, f)).toContain('retirado(a) el 2026-11-03');
    expect(textoCertificado({ tipo: 'notas', datos }, f)).toContain('documento 123, matriculado(a)');
    expect(textoCertificado({ tipo: 'notas', datos: { ...datos, documento: null } }, f)).toContain('Que Ana Ruiz, matriculado(a)');
  });
  it('traduce errores conocidos y oculta los desconocidos', () => {
    expect(mensajeSecretaria(new Error('sin_periodos_cerrados'))).toContain('periodos cerrados');
    expect(mensajeSecretaria(new Error('duplicate key'))).toContain('No se pudo completar');
  });
});
