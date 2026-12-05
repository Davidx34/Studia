import { describe, expect, it } from 'vitest';
import { correctionReason, correctionsBlock, loadCorrectionsBlock, MAX_CORRECTIONS, type CorrectionRow } from './corrections';
import { MAX_TEACHER_REASON, classifyReason, teacherReason } from './errorTaxonomy';

const row = (q: string, over: Partial<CorrectionRow> = {}): CorrectionRow => ({ q, module_id: 'otro', review_status: 'rejected', review_reason: 'La respuesta marcada es incorrecta', reviewed_by: 'ai_judge', ...over });

describe('memoria de correcciones', () => {
  it('solo aprende de rechazos firmes; una falta de segunda opinion no es una correccion', () => {
    expect(correctionReason(row('x', { review_status: 'human_review' }))).toBeNull();
    expect(correctionReason(row('x', { review_reason: 'No se pudo obtener una segunda opinion.' }))).toBeNull();
    expect(correctionReason(row('x', { reviewed_by: 'teacher', review_reason: null }))).toBe('la rechazo el profesor');
    expect(correctionReason(row('x'))).toContain('incorrecta');
  });

  it('el motivo escrito por el profesor llega limpio al generador y nunca se toma por fallo de infraestructura', () => {
    expect(teacherReason('   ')).toBeNull();
    expect(teacherReason(undefined)).toBeNull();
    expect(teacherReason('a'.repeat(500))).toHaveLength('[profesor] '.length + MAX_TEACHER_REASON);
    const saved = teacherReason('El juez no pudo ver\nque está duplicada')!;
    expect(correctionReason(row('x', { reviewed_by: 'teacher', review_reason: saved }))).toBe('la rechazo el profesor (El juez no pudo ver que está duplicada)');
    expect(classifyReason(teacherReason('Está duplicada'))).toBe('duplicada');
  });

  it('primero las del mismo modulo, despues las del mismo tema, sin repetir y con tope', () => {
    const b = correctionsBlock(
      [row('Pregunta sobre volcanes y sismos activos'), row('Pregunta sobre la ciudadania romana'), row('Pregunta propia de este modulo', { module_id: 'm1' }), row('Pregunta propia de este modulo', { module_id: 'm1' })],
      'm1',
      'La ciudadania en Roma'
    );
    const lines = b.split('\n').slice(1);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain('propia de este modulo');
    expect(lines[1]).toContain('ciudadania romana');
    expect(correctionsBlock(Array.from({ length: 40 }, (_, i) => row(`Pregunta numero ${i} del banco`)), 'm1', '').split('\n').length - 1).toBeLessThanOrEqual(MAX_CORRECTIONS);
  });

  it('sin rechazos, sin cliente o con fallo devuelve vacio', async () => {
    expect(correctionsBlock([], 'm1', '')).toBe('');
    expect(await loadCorrectionsBlock(null, 'c')).toBe('');
    expect(await loadCorrectionsBlock({ from: () => { throw new Error('boom'); } }, 'c')).toBe('');
  });
});
