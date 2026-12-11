import { describe, expect, it } from 'vitest';
import type { Resumen } from '@/lib/academico/estudiante';
import { fichaEstudiante, limpiar, misTemas, necesitaAdulto, personasMias, tipoDeRiesgo, type Intento } from './asistente';

const escuela: Resumen = {
  yo: { id: 'x', nombre: 'Rojas Pérez Valentina', grupo: '6.º A', grado: 6, nota_aprobacion: 60, anio: 2027, institucion: { id: 'i', nombre: 'Colegio', color: null, logo_url: null } },
  niveles: [],
  periodos: [{ numero: 1, nombre: 'Periodo 1', cerrado: false }],
  materias: [{ asignatura: 'Matemáticas', docente: 'Carlos Mendoza', periodos: [{ numero: 1, cerrado: false, valor: 55, nivel: null, aprobada: false }], actividades: [] }],
  asistencia: { clases: 10, asistio: 9, falto: 1, retardo: 0, evasion: 0, sin_justificar: 1 },
  horario: [],
  citaciones: [{ motivo: 'Motivo reservado', fecha_cita: null, estado: 'pendiente' }],
  avisos: [{ titulo: 'Entrega', cuerpo: 'El profesor Mendoza recibe a Valentina en mendoza@colegio.co', fecha_evento: null, publicado_en: '2026-12-01' }],
};

describe('ficha de Toñito', () => {
  const personas = personasMias('Valentina Rojas', escuela);
  const ficha = fichaEstudiante({ temas: [], dias: 2, modulo: null, escuela, comunicados: [], hoy: new Date('2026-12-11T12:00:00Z') }, personas);

  it('lleva sus cifras sin nombres, correos ni citaciones', () => {
    expect(ficha).toContain('Matemáticas 55');
    expect(ficha).toContain('faltas 1');
    for (const prohibido of ['Valentina', 'Rojas', 'Mendoza', 'Carlos', '@colegio', 'Motivo reservado']) expect(ficha).not.toContain(prohibido);
    expect(ficha.split('\n').length).toBeGreaterThan(5);
  });

  it('limpia lo que escribe el estudiante', () => {
    expect(limpiar('soy valentina, mi numero es 300 123 4567', personas)).toBe('soy {nombre}, mi numero es [número]');
  });

  it('ordena los temas del mas flojo al mas firme', () => {
    const i = (q: string, tag: string, ok: boolean, dia: number): Intento => ({ question_id: q, module_id: 'm', concept_tag: tag, was_correct: ok, attempted_at: `2026-12-0${dia}T10:00:00Z` });
    const t = misTemas([i('a', 'x', false, 1), i('a', 'x', true, 2), i('b', 'x', true, 1), i('c', 'x', true, 1), i('d', 'y', false, 1), i('e', 'y', false, 1), i('f', 'y', true, 1)], new Map([['y', 'Fracciones']]));
    expect(t.map((x) => [x.nombre, x.primero, x.ahora])).toEqual([['Fracciones', 33, 33], ['x', 67, 100]]);
  });

  it('dice de que tipo es el riesgo', () => {
    expect(tipoDeRiesgo('quiero morirme')).toBe('hacerse daño o no querer vivir');
    expect(tipoDeRiesgo('en mi casa me pegan')).toBe('maltrato en casa o en otro lugar');
    expect(tipoDeRiesgo('un adulto abusa de mí')).toBe('abuso');
    expect(tipoDeRiesgo('me esta amenazando un compañero')).toBe('amenazas');
    expect(tipoDeRiesgo('explícame las fracciones')).toBe(null);
  });

  it('reconoce cuando hace falta un adulto', () => {
    for (const s of ['Quiero morirme', 'a veces me corto', 'en mi casa me pegan', 'no quiero seguir viviendo', 'pienso en el suicidio']) expect(necesitaAdulto(s)).toBe(true);
    for (const s of ['me muero de la risa', '¿cómo se corta una fracción?', 'explícame la fotosíntesis']) expect(necesitaAdulto(s)).toBe(false);
  });
});
