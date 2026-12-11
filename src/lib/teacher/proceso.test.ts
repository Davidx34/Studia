import { describe, expect, it } from 'vitest';
import type { AttemptIn, ClassInput } from './attention';
import { procesoDeClase } from './proceso';

const ahora = new Date('2026-12-11T12:00:00Z');
const intento = (q: number, ok: boolean, dia: number): AttemptIn => ({ student_id: 'a', module_id: 'm', question_id: `q${q}`, was_correct: ok, attempted_at: `2026-12-0${dia}T10:00:00Z`, concept_tag: 'estados_agua' });

const clase: ClassInput = {
  id: 'c',
  name: 'Clase',
  students: [{ id: 'a', name: 'Ana' }, { id: 'b', name: 'Beto' }],
  modules: [{ id: 'm', title: 'Agua' }],
  // Seis preguntas: falladas al principio, acertadas despues, en tres dias distintos.
  attempts: [1, 2, 3, 4, 5, 6].flatMap((q) => [intento(q, false, (q % 3) + 5), intento(q, true, 9)]),
  progressSeen: [],
  pendingReview: 0,
  failedMaterials: 0,
};

describe('proceso de la clase para el tablero', () => {
  const p = procesoDeClase(clase, ahora);

  it('compara el primer intento con el ultimo', () => {
    expect(p).toMatchObject({ conDatos: 1, inicial: 0, dominio: 100, pocos: 1 });
    expect(p.lecturas[0]).toMatchObject({ nombre: 'Ana', perfil: 'persevera', repetidos: 0 });
  });

  it('nombra el tema con la etiqueta o el concepto', () => {
    expect(p.temas[0].nombre).toBe('estados agua');
    expect(procesoDeClase(clase, ahora, new Map([['estados_agua', 'Estados del agua']])).temas[0].nombre).toBe('Estados del agua');
  });
});
