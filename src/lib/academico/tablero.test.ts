import { describe, expect, it } from 'vitest';
import { asistenciaDe, porcentajeDe, prioridades, type Tablero } from './tablero';

const sano: Tablero = {
  matricula: { activos: 100, retirados: 1 },
  tendencia: [{ numero: 1, promedio: 75, estudiantes: 100, con_reprobadas: 8, en_riesgo: 4 }, { numero: 2, promedio: 76, estudiantes: 100, con_reprobadas: 7, en_riesgo: 3 }],
  grados: [], areas: [{ area: 'Matemáticas', promedio: 72, reprobacion: 12 }],
  asistencia: { actual: { registros: 100, presentes: 97, sin_justificar: 1 }, anterior: { registros: 100, presentes: 98, sin_justificar: 1 } },
  convivencia: {}, registro: { cursos: 50, sin_docente: 0, sin_notas: 1, sin_asistencia: 0 }, aprendizaje: { cursos_conectados: 0, con_cuenta: 0 },
  pendientes: { permisos: 0, pqr_abiertas: 2, pqr_vencidas: 0, citaciones_sin_respuesta: 0, citaciones_no_pueden: 0, sin_acudiente: 0, sin_documento: 0, cursos_sin_docente: 0 },
};

describe('prioridades', () => {
  it('un colegio al dia no tiene prioridades', () => expect(prioridades(sano)).toEqual([]));
  it('ordena lo alto primero y dice la cifra', () => {
    const p = prioridades({
      ...sano,
      tendencia: [{ numero: 1, promedio: 75, estudiantes: 100, con_reprobadas: 8, en_riesgo: 4 }, { numero: 2, promedio: 70, estudiantes: 100, con_reprobadas: 30, en_riesgo: 20 }],
      areas: [{ area: 'Matemáticas', promedio: 60, reprobacion: 40 }],
      registro: { cursos: 50, sin_docente: 2, sin_notas: 10, sin_asistencia: 0 },
      pendientes: { ...sano.pendientes, permisos: 3, pqr_vencidas: 1 },
    });
    expect(p.map((x) => x.nivel)).toEqual(['alta', 'alta', 'alta', 'alta', 'media', 'media', 'media']);
    expect(p[0].detalle).toContain('20 de 100 (20 %)');
    expect(p.find((x) => x.titulo === 'Áreas con más reprobación')?.detalle).toBe('Matemáticas 40 %');
  });
  it('la asistencia baja es alta; si solo cae, es media; sin datos no se inventa', () => {
    expect(prioridades({ ...sano, asistencia: { actual: { registros: 100, presentes: 85, sin_justificar: 5 } } })[0]).toMatchObject({ nivel: 'alta', titulo: 'Asistencia baja' });
    expect(prioridades({ ...sano, asistencia: { actual: { registros: 100, presentes: 92, sin_justificar: 5 }, anterior: { registros: 100, presentes: 98, sin_justificar: 1 } } })[0].titulo).toBe('La asistencia está bajando');
    expect(prioridades({ ...sano, asistencia: {} })).toEqual([]);
    expect(prioridades({ ...sano, tendencia: [] })).toEqual([]);
  });
  it('porcentajes sin total son nulos', () => {
    expect(porcentajeDe(1, 0)).toBeNull();
    expect(asistenciaDe(undefined)).toBeNull();
  });
});
