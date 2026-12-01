import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import { aCsv, agrupar, indiceNivel, porcentaje, total, type FilaResumen } from './reportes';
import { tonoNivel, NIVELES } from './colores';

const niveles = [
  { nombre: 'Bajo', sigla: 'DB', desde: 1 },
  { nombre: 'Básico', sigla: 'DBs', desde: 60 },
  { nombre: 'Alto', sigla: 'DA', desde: 80 },
  { nombre: 'Superior', sigla: 'DS', desde: 90 },
];
const fila = (grado: number, suma: number, con: number, n: number[]): FilaResumen => ({
  asignacion: `${grado}`, grado, letra: 'A', asignatura: 'Mat', estudiantes: con, con_nota: con, suma, niveles: n, esperadas: 100, puestas: 80,
});

describe('niveles', () => {
  it('ubica cada nota en su nivel, con los limites incluidos', () => {
    expect([1, 59, 60, 79, 80, 89, 90, 100].map((v) => indiceNivel(niveles, v))).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(indiceNivel(niveles, 0)).toBe(-1);
  });
  it('el primero es rojo y el ultimo verde sea cual sea la cantidad', () => {
    expect([0, 1, 2, 3].map((i) => tonoNivel(i, 4))).toEqual([...NIVELES]);
    expect(tonoNivel(2, 3)).toBe(NIVELES[3]);
    expect(tonoNivel(1, 3)).not.toBe(NIVELES[0]);
  });
});

describe('agregados', () => {
  const filas = [fila(1, 150, 2, [1, 1, 0, 0]), fila(1, 90, 1, [0, 0, 0, 1]), fila(2, 0, 0, [])];
  it('promedia por estudiante, no por curso', () => {
    expect(total(filas)).toMatchObject({ promedio: 80, con_nota: 3, perdidas: 1, esperadas: 300, puestas: 240 });
  });
  it('agrupa y no inventa promedio sin datos', () => {
    const g = agrupar(filas, (f) => `${f.grado}`);
    expect(g.map((x) => [x.clave, x.promedio])).toEqual([['1', 80], ['2', null]]);
  });
  it('porcentajes sin dividir por cero', () => {
    expect(porcentaje(1, 3)).toBe(33);
    expect(porcentaje(0, 0)).toBe(0);
  });
});

describe('aCsv', () => {
  it('usa punto y coma, coma decimal y neutraliza formulas', () => {
    expect(aCsv([['Curso', 'Promedio'], ['1.º A', 72.5], ['=SUMA(A1)', null], ['a;b "c"', 3]])).toBe('Curso;Promedio\r\n1.º A;72,5\r\n\'=SUMA(A1);\r\n"a;b ""c""";3');
  });
});

describe('contraste de los colores del control academico', () => {
  const css = fs.readFileSync(path.join(process.cwd(), 'src/app/globals.css'), 'utf8').replace(/\r\n/g, '\n');
  const bloque = (desde: string, hasta: string) => {
    const b = css.slice(css.indexOf(desde), css.indexOf(hasta));
    const out: Record<string, number[]> = {};
    for (const m of Array.from(b.matchAll(/--c-([a-z0-9-]+):\s*(\d+)\s+(\d+)\s+(\d+);/g))) out[m[1]] = [Number(m[2]), Number(m[3]), Number(m[4])];
    return out;
  };
  const luz = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contraste = (a: number[], b: number[]) => {
    const [x, y] = [luz(a), luz(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const temas = {
    oscuro: bloque(':root {\n  --c-bg', '/* Tema claro'),
    claro: bloque('html[data-theme="light"] .theme-scope {', '.theme-scope {\n  background'),
  };
  it.each(Object.entries(temas))('tema %s: cada color se lee sobre la tarjeta y sobre su propio tinte', (_n, t) => {
    for (const k of ['cat1', 'cat2', 'cat3', 'cat4', 'cat5', 'cat6', 'n1', 'n2', 'n3', 'n4']) {
      for (const base of ['surface', 'surface-2']) {
        const tinte = t[k].map((v, i) => Math.round(v * 0.15 + t[base][i] * 0.85));
        expect(contraste(t[k], t[base]), `${k} sobre ${base}`).toBeGreaterThanOrEqual(4.5);
        expect(contraste(t[k], tinte), `${k} sobre su tinte en ${base}`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
