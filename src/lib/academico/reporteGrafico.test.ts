import { describe, expect, it } from 'vitest';
import fs from 'fs';
import type { EstudianteConsolidado } from './consolidado';
import { aplanar, conclusiones, filtrar, leerPlantillas, nivelDe, pctReprobadas, porEstudiante, promedio } from './reporteGrafico';

const estudiantes: EstudianteConsolidado[] = [
  { id: 'e1', nombre: 'Uno', grado: 6, letra: 'A', notas: { Mate: 40, Lengua: 50, Ciencias: 55 } },
  { id: 'e2', nombre: 'Dos', grado: 6, letra: 'B', notas: { Mate: 90, Lengua: 80 } },
  { id: 'e3', nombre: 'Tres', grado: 7, letra: 'A', notas: {} },
];
const NIVELES = [
  { nombre: 'Bajo', sigla: 'BJ', desde: 1 },
  { nombre: 'Básico', sigla: 'BS', desde: 60 },
  { nombre: 'Alto', sigla: 'A', desde: 80 },
  { nombre: 'Superior', sigla: 'S', desde: 90 },
];

describe('reportes graficos', () => {
  const notas = aplanar(estudiantes);

  it('aplana, filtra y promedia; sin notas no inventa un cero', () => {
    expect(notas).toHaveLength(5);
    expect(filtrar(notas, 6, 'Mate').map((x) => x.n)).toEqual([40, 90]);
    expect(promedio(notas)).toBe(63);
    expect(promedio(filtrar(notas, 7, ''))).toBeNull();
    expect(pctReprobadas(notas, 60)).toBe(60);
  });

  it('la nota para aprobar se puede mover y cambia quien esta en riesgo', () => {
    expect(porEstudiante(notas, 60).filter((e) => e.perdidas > 0).map((e) => e.id)).toEqual(['e1']);
    expect(porEstudiante(notas, 85).filter((e) => e.perdidas > 0).map((e) => e.id)).toEqual(['e1', 'e2']);
    expect([59, 60, 80, 95].map((n) => nivelDe(n, 60, NIVELES))).toEqual([0, 1, 2, 3]);
    expect(nivelDe(65, 70, NIVELES)).toBe(0);
    expect(nivelDe(65, 60, [])).toBe(1);
  });

  it('las conclusiones salen de los datos', () => {
    const antes = notas.map((x) => ({ ...x, n: x.n - 5 }));
    const c = conclusiones(notas, antes, 60, (x) => x.curso);
    expect(c[0]).toBe('El promedio subió 5 puntos frente al periodo anterior.');
    expect(c.join(' ')).toContain('1 estudiante va perdiendo 3 o más');
    expect(conclusiones([], null, 60, (x) => x.curso)).toEqual(['Todavía no hay notas con estos filtros.']);
  });

  it('las plantillas guardadas que no se entienden se descartan', () => {
    expect(leerPlantillas('no es json')).toEqual([]);
    expect(leerPlantillas(JSON.stringify([{ nombre: ' Mia ', bloques: ['cifras', 'inventado'] }, { nombre: '', bloques: ['cifras'] }]))).toEqual([{ nombre: 'Mia', detalle: 'Mi plantilla', bloques: ['cifras'] }]);
  });

  it('la funcion de la base limita al docente a sus cursos y niega a los anonimos', () => {
    const sql = fs.readFileSync('supabase/migrations/135_escolar_reporte_notas.sql', 'utf8');
    expect(sql).toContain('d.usuario_id = (SELECT auth.uid())');
    expect(sql).toContain('g.id IN (SELECT grupo_id FROM cursos)');
    expect(sql).toContain('FROM PUBLIC, anon');
  });
});
