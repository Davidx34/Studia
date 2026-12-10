import { describe, expect, it } from 'vitest';
import type { CursoSeguimiento } from './coordinacion';
import { bajaron, porDocente, tarjetasCurso } from './inicio';
import type { Nota } from './reporteGrafico';

const nota = (estudiante: string, asignatura: string, n: number): Nota => ({ estudiante, nombre: estudiante, grado: 6, curso: '6A', asignatura, n });

describe('tableros de inicio', () => {
  it('la tarjeta del curso trae promedio, cambio, por debajo y lo que falta por registrar', () => {
    const filas = [{ asignacion: 'a1', grado: 6, letra: 'A', asignatura: 'Sociales', estudiantes: 2, con_nota: 2, suma: 120, niveles: [1, 1], esperadas: 4, puestas: 3 }];
    const notas = [nota('ana', 'Sociales', 70), nota('luis', 'Sociales', 50)].map((x) => ({ ...x, curso: tarjetasCurso(filas, [], [], 60)[0].curso }));
    const antes = notas.map((x) => ({ ...x, n: 80 }));
    expect(tarjetasCurso(filas, notas, antes, 60)[0]).toMatchObject({ promedio: 60, cambio: -20, debajo: 1, registrado: 75, faltan: 1 });
  });

  it('solo compara asignaturas con nota en los dos periodos', () => {
    const antes = [nota('ana', 'Sociales', 80), nota('luis', 'Sociales', 80), nota('luis', 'Arte', 100)];
    const ahora = [nota('ana', 'Sociales', 60), nota('luis', 'Sociales', 79), nota('ana', 'Ingles', 10)];
    expect(bajaron(ahora, antes, 60)).toEqual([{ id: 'ana', nombre: 'ana', curso: '6A', antes: 80, ahora: 60 }]);
  });

  it('agrupa por docente y pone primero a quien tiene mas por revisar', () => {
    const base = { asignacion: 'x', grado: 6, letra: 'A', asignatura: 'Sociales', area: null, estudiantes: 10, actividades: 2, notas: 20, ultima_nota: null, clases: 1, ultima_clase: '2026-12-09', promedio: 70, reprobados: 1, con_nota: 10, comunicados: 0, vinculada: false, modulos: 0, ultimo_modulo: null, activos: 0, puntaje_app: null };
    const cursos: CursoSeguimiento[] = [{ ...base, docente: 'Alba' }, { ...base, docente: 'Beto', actividades: 0 }];
    const r = porDocente(cursos, new Date('2026-12-10'));
    expect(r.map((d) => [d.nombre, d.porRevisar])).toEqual([['Beto', 1], ['Alba', 0]]);
    expect(r[1]).toMatchObject({ promedio: 70, debajo: 10 });
  });
});
