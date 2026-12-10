import { describe, expect, it, vi } from 'vitest';
import { nombreGrupo } from '@/lib/academico/notas';
import type { Nota } from '@/lib/academico/reporteGrafico';
import { armarFicha, mostrarNombres, ocultarNombres, personasDe, preguntarGroq } from './asistente';

const curso = nombreGrupo(6, 'A');
const nota = (estudiante: string, nombre: string, n: number): Nota => ({ estudiante, nombre, grado: 6, curso, asignatura: 'Sociales', n });
const notas = [nota('u1', 'Pérez Gómez Juan David', 48), nota('u2', 'de la Cruz Ana María', 90), nota('u3', 'Ruiz Juan Pablo', 70)];
const personas = personasDe(notas);

describe('asistente del docente', () => {
  it('oculta nombres completos, parciales, sin tildes y ambiguos', () => {
    expect(ocultarNombres('¿Cómo va juan david perez?', personas).texto).toBe('¿Cómo va E1?');
    expect(ocultarNombres('Compara a Ana Maria con Gómez.', personas).texto).toBe('Compara a E2 con E1.');
    const ambiguo = ocultarNombres('¿Y Juan?', personas);
    expect(ambiguo.texto).toBe('¿Y E1 o E3?');
    expect(ambiguo.mencionados).toEqual(['E1', 'E3']);
    expect(ocultarNombres('¿Qué hago primero hoy?', personas).texto).toBe('¿Qué hago primero hoy?');
  });

  it('la ficha no lleva ningun nombre ni identificador', () => {
    const filas = [{ asignacion: 'asig-1', grado: 6, letra: 'A', asignatura: 'Sociales', estudiantes: 3, con_nota: 3, suma: 208, niveles: [1, 2], esperadas: 9, puestas: 7 }];
    const ficha = armarFicha({ periodo: 'Periodo 2', cerrado: false, corte: 60, maximo: 100, filas, notas, antes: notas.map((x) => ({ ...x, n: 80 })), personas, mencionados: ['E2'] });
    for (const secreto of ['Juan', 'Pérez', 'Ana', 'Cruz', 'Ruiz', 'u1', 'asig-1']) expect(ficha).not.toContain(secreto);
    expect(ficha).toContain('E1');
    expect(ficha).toContain('Total de notas por registrar: 2.');
    expect(ficha).toContain('E2 (');
  });

  it('vuelve a poner los nombres en la respuesta', () => {
    expect(mostrarNombres('E1 y E99 necesitan apoyo', personas)).toBe('Pérez Gómez Juan David y E99 necesitan apoyo');
  });

  it('solo llama a Groq y usa el modelo de respaldo si el primero falla', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const pedir = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 429 })).mockResolvedValueOnce(new Response(JSON.stringify({ choices: [{ message: { content: '**Hola**' } }] })));
    expect(await preguntarGroq('ficha', [{ rol: 'usuario', texto: 'hola' }], 'k', pedir as unknown as typeof fetch)).toBe('Hola');
    expect(pedir.mock.calls.map((c) => c[0])).toEqual(Array(2).fill('https://api.groq.com/openai/v1/chat/completions'));
    expect(JSON.parse(pedir.mock.calls[1][1].body).model).toBe('openai/gpt-oss-20b');
  });
});
