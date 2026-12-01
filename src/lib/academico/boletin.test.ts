import { describe, expect, it } from 'vitest';
import { acumulado, promocion, type EstudianteBoletin } from './boletin';

const periodos = [1, 2, 3, 4].map((numero) => ({ numero, peso: 25 }));
const estudiante = (...materias: number[][]): EstudianteBoletin => ({
  id: 'e',
  nombre: 'E',
  asistencia: { faltas: 0, retardos: 0, evasiones: 0, justificadas: 0 },
  asignaturas: materias.map((notas, i) => ({ nombre: `A${i}`, docente: null, logros: [], observacion: null, notas: Object.fromEntries(notas.map((n, p) => [String(p + 1), n])) })),
});
const regla = { periodos, periodos_del_anio: 4, max_reprobadas: 2 };

describe('acumulado', () => {
  it('pondera solo los periodos con nota y redondea el medio hacia arriba', () => {
    expect(acumulado({ '1': 59, '2': 60 }, periodos)).toBe(60);
    expect(acumulado({ '1': 80 }, periodos)).toBe(80);
    expect(acumulado({}, periodos)).toBeNull();
  });
  it('respeta pesos distintos', () => {
    expect(acumulado({ '1': 40, '2': 80 }, [{ numero: 1, peso: 20 }, { numero: 2, peso: 80 }])).toBe(72);
  });
});

describe('promocion', () => {
  const mala = [50, 50, 50, 50];
  const buena = [80, 80, 80, 80];
  it('promueve con dos perdidas y no con tres', () => {
    expect(promocion(estudiante(mala, mala, buena), regla, 60)).toEqual({ estado: 'promovido', perdidas: ['A0', 'A1'] });
    expect(promocion(estudiante(mala, mala, mala), regla, 60).estado).toBe('no_promovido');
  });
  it('no da resultado con el año a medias', () => {
    expect(promocion(estudiante([50, 50]), { ...regla, periodos: periodos.slice(0, 2) }, 60).estado).toBe('en_curso');
    expect(promocion(estudiante(buena, [90, 90, 90]), regla, 60).estado).toBe('en_curso');
    expect(promocion(estudiante(), regla, 60).estado).toBe('en_curso');
  });
  it('una asignatura sin ninguna nota no cuenta como perdida', () => {
    expect(promocion(estudiante([]), regla, 60).perdidas).toEqual([]);
  });
});
