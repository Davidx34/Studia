import { describe, expect, it } from 'vitest';
import { leerCurso, leerFecha, leerGrado, leerHoja, partir, PLANTILLA, resumenPorCurso } from './importar';

describe('partir', () => {
  it('detecta tabulador, punto y coma y coma, y respeta comillas', () => {
    expect(partir('a\tb\n1\t2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(partir('a;b\r\n1;2\r\n')).toEqual([['a', 'b'], ['1', '2']]);
    expect(partir('a,b\n"x, y",2')).toEqual([['a', 'b'], ['x, y', '2']]);
    expect(partir('﻿a;b\n"di ""hola""";2')[1][0]).toBe('di "hola"');
  });
});

describe('lecturas', () => {
  it('grado en numero, palabra o con simbolos', () => {
    expect([leerGrado('5'), leerGrado('5.º'), leerGrado('Quinto'), leerGrado('Transición'), leerGrado('Once'), leerGrado('12'), leerGrado('x')]).toEqual([5, 5, 5, 0, 11, null, null]);
  });
  it('curso combinado', () => {
    expect([leerCurso('5A'), leerCurso('5.º b'), leerCurso('10-C'), leerCurso('Sexto D'), leerCurso('abc')]).toEqual([
      { grado: 5, letra: 'A' }, { grado: 5, letra: 'B' }, { grado: 10, letra: 'C' }, { grado: 6, letra: 'D' }, null,
    ]);
  });
  it('fechas validas y rechazo de las imposibles', () => {
    expect([leerFecha('2019-03-15'), leerFecha('15/03/2019'), leerFecha(''), leerFecha('31/02/2019'), leerFecha('ayer')]).toEqual(['2019-03-15', '2019-03-15', '', null, null]);
  });
});

describe('leerHoja', () => {
  it('la plantilla se lee sin errores', () => {
    const r = leerHoja(PLANTILLA);
    expect(r.errores).toEqual([]);
    expect(r.filas[0]).toMatchObject({ grado: 1, letra: 'A', apellidos: 'Pérez Gómez', nombres: 'Ana María', fecha_nacimiento: '2019-03-15', acudiente: 'Luisa Gómez' });
  });
  it('acepta encabezados con tildes y la columna Curso', () => {
    const r = leerHoja('Curso\tApellidos\tNombres\tFecha de nacimiento\n7B\tRuiz\tSofía\t01/02/2014');
    expect(r.errores).toEqual([]);
    expect(r.filas[0]).toMatchObject({ grado: 7, letra: 'B', fecha_nacimiento: '2014-02-01' });
  });
  it('informa fila a fila lo que esta mal, contando el encabezado como fila 1', () => {
    const r = leerHoja('Grado;Grupo;Apellidos;Nombres;Documento\n1;A;Ruiz;Ana;10\n13;A;Ruiz;Luz;11\n2;AB;Ruiz;Eva;12\n3;C;Ruiz;Ivo;10\n4;D;R;Mar;13');
    expect(r.filas.length).toBe(1);
    expect(r.errores.map((e) => e.fila)).toEqual([3, 4, 5, 6]);
    expect(r.errores[2].motivo).toContain('documento repetido (fila 2)');
  });
  it('pide las columnas que faltan y avisa las que ignora', () => {
    expect(leerHoja('Nombres;Notas\nAna;x').errores[0].motivo).toBe('Faltan columnas: Apellidos, Grado y Grupo (o Curso).');
    expect(leerHoja('Grado;Grupo;Apellidos;Nombres;Talla\n1;A;Ruiz;Ana;M').ignoradas).toEqual(['Talla']);
    expect(leerHoja('').errores[0].motivo).toBe('La hoja está vacía.');
  });
  it('salta filas en blanco y resume por curso', () => {
    const r = leerHoja('Grado;Grupo;Apellidos;Nombres\n1;A;Ruiz;Ana\n;;;\n1;A;Paz;Eva\n2;B;Luna;Ivo');
    expect(r.filas.length).toBe(3);
    expect(resumenPorCurso(r.filas)).toEqual([{ curso: '1.º A', n: 2 }, { curso: '2.º B', n: 1 }]);
  });
});
