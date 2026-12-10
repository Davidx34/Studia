import { describe, expect, it } from 'vitest';
import type { CursoSeguimiento } from '@/lib/academico/coordinacion';
import type { Nota } from '@/lib/academico/reporteGrafico';
import { mostrarNombres, ocultarNombres, personasDe } from './asistente';
import { docentesDe, fichaDireccion } from './direccion';

const notas: Nota[] = [{ estudiante: 'u1', nombre: 'Pérez Juan', grado: 6, curso: '6.º A', asignatura: 'Sociales', n: 40 }];
const cursos = [{ asignacion: 'x', grado: 6, letra: 'A', asignatura: 'Sociales', area: null, docente: 'Marta Lucía Gil', estudiantes: 1, actividades: 0, notas: 0, ultima_nota: null, clases: 0, ultima_clase: null, promedio: 40, reprobados: 1, con_nota: 1, comunicados: 0, vinculada: false, modulos: 0, ultimo_modulo: null, activos: 0, puntaje_app: null }] satisfies CursoSeguimiento[];

describe('asistente de direccion', () => {
  const estudiantes = personasDe(notas);
  const docentes = docentesDe(cursos);

  it('ni estudiantes ni docentes salen con su nombre', () => {
    const ficha = fichaDireccion({ periodo: 'Periodo 2', cerrado: false, corte: 60, maximo: 100, areas: ['Sociales'], notas, antes: [], cursos, tablero: null, estudiantes, docentes, mencionados: [], hoy: new Date('2026-12-10') });
    for (const secreto of ['Pérez', 'Juan', 'Marta', 'Gil', 'u1']) expect(ficha).not.toContain(secreto);
    expect(ficha).toContain('- D1: 1 cursos');
    expect(ficha).toContain('E1 (6.º A): 1 perdidas');
    expect(ficha).toContain('solo ve su área');
  });

  it('oculta el nombre del docente en la pregunta y lo devuelve en la respuesta', () => {
    const todos = [...docentes, ...estudiantes];
    expect(ocultarNombres('¿Cómo van los cursos de marta lucia?', todos).texto).toBe('¿Cómo van los cursos de D1?');
    expect(mostrarNombres('D1 y E1', todos)).toBe('Marta Lucía Gil y Pérez Juan');
  });
});
